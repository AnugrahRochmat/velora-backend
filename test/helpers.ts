import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { onTestFinished } from 'vitest';

import { buildServer } from '../src/api/server.ts';
import { ABANDONED_IMPORT_MS } from '../src/config.ts';
import { openDatabase, type VeloraDatabase } from '../src/storage/database.ts';
import { createResultStore } from '../src/storage/import-result.ts';
import { createRideStore } from '../src/storage/rides.ts';

/**
 * Saves a ride into a database of an older version, which the ride store no longer
 * writes to: no shape, and readings only as the test gives them.
 */
export function saveRideWithoutShape(
  database: VeloraDatabase,
  ride: { startedAt: string; distanceKm: number; originalFile: string },
  elevation: [secondsFromStart: number, altitudeM: number | null][] = [],
): void {
  const added = database
    .prepare(
      `INSERT INTO rides (started_at, distance_km, riding_seconds, total_seconds,
        source_file_name, original_file, imported_at)
      VALUES (@startedAt, @distanceKm, 3600, 3600, 'a.fit', @originalFile, @startedAt)`,
    )
    .run(ride);
  const insert = database.prepare(
    'INSERT INTO readings (ride_id, seconds_from_start, altitude_m) VALUES (?, ?, ?)',
  );
  for (const reading of elevation) {
    insert.run(added.lastInsertRowid, ...reading);
  }
}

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
  abandonAfterMs = ABANDONED_IMPORT_MS,
) {
  const database = openDatabase(dataDir);
  const rideStore = createRideStore(database, dataDir);
  const server = await buildServer({
    frontendDir,
    logger: false,
    port,
    rideStore,
    resultStore: createResultStore(database),
    abandonAfterMs,
  });
  onTestFinished(async () => {
    await server.close();
    database.close();
  });
  return server;
}
