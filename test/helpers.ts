import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { onTestFinished } from 'vitest';

import { buildServer } from '../src/api/server.ts';
import { openDatabase } from '../src/storage/database.ts';
import { createRideStore } from '../src/storage/rides.ts';

export const START_PAGE = '<!doctype html><title>Invented start page</title>';

/** A temporary folder that is removed when the test ends. */
export function makeTemporaryFolder(): string {
  const folder = mkdtempSync(path.join(tmpdir(), 'velora-test-'));
  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
  });
  return folder;
}

/** A small invented stand-in for `frontend/dist`. */
export function writeInventedFrontend(folder: string): void {
  mkdirSync(path.join(folder, 'assets'), { recursive: true });
  writeFileSync(path.join(folder, 'index.html'), START_PAGE);
  writeFileSync(path.join(folder, 'assets', 'app.js'), 'export {};');
}

/** A server with its own data folder. Port 80 is what `inject` names by itself. */
export async function startTestServer(
  frontendDir: string,
  dataDir = makeTemporaryFolder(),
  port = 80,
) {
  const database = openDatabase(dataDir);
  const rideStore = createRideStore(database, dataDir);
  const server = await buildServer({ frontendDir, logger: false, port, rideStore });
  onTestFinished(async () => {
    await server.close();
    database.close();
  });
  return server;
}
