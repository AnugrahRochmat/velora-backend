import { existsSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

import { buildServer } from './api/server.ts';
import {
  ALREADY_RUNNING_CLOSE_MS,
  ASK_ADDRESS_TIMEOUT_MS,
  BACKEND_DIR,
  FRONTEND_DIR,
  HOST,
  LOG_FILE_NAME,
  loadEnvFile,
  readSettings,
  type Settings,
} from './config.ts';
import {
  addressTaken,
  ALREADY_RUNNING,
  cannotSaveFiles,
  NOT_SET_UP,
  running,
} from './logic/window-texts.js';
import { prepareDataFolder } from './storage/data-folder.ts';
import { findAtAddress, type Occupant } from './system/address.ts';
import { openBrowser } from './system/browser.ts';
import { onStopRequest } from './system/stop-signals.ts';

type Server = Awaited<ReturnType<typeof buildServer>>;

/** Starts Velora, or says in the window why it cannot. */
export async function startVelora(): Promise<void> {
  // From the first moment: Ctrl+C is never a failure, so it must not end as one.
  const started: { server?: Server } = {};
  onStopRequest(async () => {
    await started.server?.close();
    process.exit(0);
  });
  loadEnvFile();
  const settings = readSettings(process.env, BACKEND_DIR);
  if (!existsSync(path.join(FRONTEND_DIR, 'index.html'))) {
    fail(NOT_SET_UP);
    return;
  }
  const address = `http://${HOST}:${String(settings.port)}`;
  const occupant = await findAtAddress(address, ASK_ADDRESS_TIMEOUT_MS);
  if (occupant !== 'nothing') {
    await leaveToOccupant(occupant, address);
    return;
  }
  try {
    prepareDataFolder(settings.dataDir, LOG_FILE_NAME);
  } catch {
    // There is nowhere to log this: the log lives in the folder that cannot be written.
    fail(cannotSaveFiles(settings.dataDir));
    return;
  }
  started.server = await createServer(settings);
  await serve(started.server, settings.port, address);
}

function createServer({ dataDir, logLevel }: Settings): Promise<Server> {
  return buildServer({
    frontendDir: FRONTEND_DIR,
    logger: { level: logLevel, file: path.join(dataDir, LOG_FILE_NAME) },
  });
}

async function serve(server: Server, port: number, address: string): Promise<void> {
  if (!(await listen(server, port))) {
    // Another start or program took the address since it was asked.
    await leaveToOccupant(await findAtAddress(address, ASK_ADDRESS_TIMEOUT_MS), address);
    return;
  }
  console.log(running(address));
  openBrowser(address, (error) => {
    // The window already shows the address, so the user can still get there.
    server.log.warn(error, 'The browser could not be opened.');
  });
}

/** False when the port is in use. */
async function listen(server: Server, port: number): Promise<boolean> {
  try {
    await server.listen({ host: HOST, port });
    return true;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'EADDRINUSE') {
      return false;
    }
    throw error;
  }
}

async function leaveToOccupant(occupant: Occupant, address: string): Promise<void> {
  if (occupant !== 'velora') {
    fail(addressTaken(address));
    return;
  }
  console.log(ALREADY_RUNNING);
  openBrowser(address, (error) => {
    console.error(error.message);
  });
  await wait(ALREADY_RUNNING_CLOSE_MS);
}

function fail(sentence: string): void {
  console.log(sentence);
  process.exitCode = 1;
}
