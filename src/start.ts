import { existsSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

import { buildServer } from './api/server.ts';
import {
  ABANDONED_IMPORT_MS,
  ALREADY_RUNNING_CLOSE_MS,
  ASK_ADDRESS_TIMEOUT_MS,
  BACKEND_DIR,
  FRONTEND_DIR,
  HOST,
  LOG_FILE_NAME,
  loadEnvFile,
  readSettings,
  readStartMode,
  type Settings,
} from './config.ts';
import { isFinishedCode } from './logic/finished-code.ts';
import { makeMissingShapes } from './logic/missing-shapes.ts';
import {
  addressTaken,
  ALREADY_RUNNING,
  cannotSaveFiles,
  NEWER_DATA,
  NOT_SET_UP,
  running,
  UNFINISHED_CODE,
} from './logic/window-texts.js';
import { prepareDataFolder } from './storage/data-folder.ts';
import { DataTooNewError, openDatabase, type VeloraDatabase } from './storage/database.ts';
import { createResultStore } from './storage/import-result.ts';
import { createLogFile } from './storage/log-file.ts';
import { createRideStore } from './storage/rides.ts';
import { findAtAddress, type Occupant } from './system/address.ts';
import { openBrowser } from './system/browser.ts';
import { readCheckout } from './system/git.ts';
import { onStopRequest } from './system/stop-signals.ts';

type Server = Awaited<ReturnType<typeof buildServer>>;

/** Starts Velora, or says in the window why it cannot. */
export async function startVelora(): Promise<void> {
  // From the first moment: Ctrl+C is never a failure, so it must not end as one.
  const started: { server?: Server; database?: VeloraDatabase } = {};
  onStopRequest(async () => {
    await started.server?.close();
    started.database?.close();
    process.exit(0);
  });
  loadEnvFile();
  const mode = readStartMode(process.argv.slice(2));
  const settings = readSettings(process.env, BACKEND_DIR, mode);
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
  if (mode.usesRealRides && !hasFinishedCode()) {
    fail(UNFINISHED_CODE);
    return;
  }
  started.database = openData(settings.dataDir);
  if (!started.database) {
    return;
  }
  const rideStore = createRideStore(started.database, settings.dataDir);
  const server = await createServer(settings, started.database, rideStore);
  started.server = server;
  // Before the first request, so that no list is ever without its shapes.
  await makeMissingShapes(rideStore, (error, message) => {
    server.log.warn(error, message);
  });
  await serve(started.server, settings.port, address);
}

/** Both repositories: the backend and the frontend whose build it serves. */
function hasFinishedCode(): boolean {
  try {
    const folders = [BACKEND_DIR, path.resolve(FRONTEND_DIR, '..')];
    return isFinishedCode(folders.map(readCheckout));
  } catch (error) {
    // Not knowing counts as unfinished. The reason is shown, not hidden.
    console.error(error instanceof Error ? error.message : error);
    return false;
  }
}

/** The database, or nothing when the window now says why it cannot be opened. */
function openData(dataDir: string): VeloraDatabase | undefined {
  try {
    prepareDataFolder(dataDir, LOG_FILE_NAME);
  } catch {
    // There is nowhere to log this: the log lives in the folder that cannot be written.
    fail(cannotSaveFiles(dataDir));
    return undefined;
  }
  try {
    return openDatabase(dataDir);
  } catch (error) {
    if (!(error instanceof DataTooNewError)) {
      throw error;
    }
    fail(NEWER_DATA);
    return undefined;
  }
}

function createServer(
  { dataDir, logLevel, port }: Settings,
  database: VeloraDatabase,
  rideStore: ReturnType<typeof createRideStore>,
): Promise<Server> {
  return buildServer({
    frontendDir: FRONTEND_DIR,
    logger: { level: logLevel, stream: createLogFile(path.join(dataDir, LOG_FILE_NAME)) },
    port,
    rideStore,
    resultStore: createResultStore(database),
    abandonAfterMs: ABANDONED_IMPORT_MS,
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
