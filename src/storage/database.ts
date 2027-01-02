import Database from 'better-sqlite3';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';

import { DATABASE_LOCK_WAIT_MS } from '../config.ts';

export const DATABASE_FILE_NAME = 'velora.db';

/**
 * One step per schema version, oldest first. A released step never changes:
 * a change to the schema is a new step.
 */
export const SCHEMA_STEPS = [
  `CREATE TABLE rides (
    id INTEGER PRIMARY KEY,
    started_at TEXT NOT NULL UNIQUE,
    distance_km REAL NOT NULL,
    riding_seconds REAL NOT NULL,
    total_seconds REAL NOT NULL,
    avg_speed_kmh REAL,
    avg_heart_rate_bpm REAL,
    avg_cadence_rpm REAL,
    climbing_m REAL,
    source_file_name TEXT NOT NULL,
    original_file TEXT NOT NULL,
    imported_at TEXT NOT NULL
  );
  CREATE TABLE readings (
    ride_id INTEGER NOT NULL REFERENCES rides (id),
    seconds_from_start REAL NOT NULL,
    latitude REAL,
    longitude REAL,
    altitude_m REAL,
    speed_kmh REAL,
    heart_rate_bpm INTEGER,
    cadence_rpm INTEGER
  );
  CREATE INDEX readings_of_ride ON readings (ride_id);`,
  // At most one row: the last ended import.
  `CREATE TABLE import_result (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    import_json TEXT NOT NULL,
    is_seen INTEGER NOT NULL
  );`,
  // Empty: not made yet. The JSON null: the ride has no elevation readings.
  `ALTER TABLE rides ADD COLUMN shape TEXT;`,
];

export class DataTooNewError extends Error {
  constructor() {
    super('The data was saved by a newer version of Velora.');
  }
}

export type VeloraDatabase = Database.Database;

/** Opens the database in the data folder, creating or upgrading it first. */
export function openDatabase(dataDir: string, steps: string[] = SCHEMA_STEPS): VeloraDatabase {
  mkdirSync(dataDir, { recursive: true });
  const database = new Database(path.join(dataDir, DATABASE_FILE_NAME));
  try {
    const version = Number(database.pragma('user_version', { simple: true }));
    // Checked before anything is written.
    if (version > steps.length) {
      throw new DataTooNewError();
    }
    // A saved ride survives a crash.
    database.pragma('journal_mode = WAL');
    database.pragma('synchronous = FULL');
    database.pragma('foreign_keys = ON');
    upgrade(database, dataDir, version, steps);
    // Only from here: before it no page is waiting, and an upgrade may wait longer.
    database.pragma(`busy_timeout = ${String(DATABASE_LOCK_WAIT_MS)}`);
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}

function upgrade(database: VeloraDatabase, dataDir: string, version: number, steps: string[]) {
  if (version === steps.length) {
    return;
  }
  if (version > 0) {
    copyBeforeUpgrade(database, dataDir, steps.length);
  }
  database.transaction(() => {
    for (const step of steps.slice(version)) {
      database.exec(step);
    }
    database.pragma(`user_version = ${String(steps.length)}`);
  })();
}

function copyBeforeUpgrade(database: VeloraDatabase, dataDir: string, newVersion: number): void {
  const copy = path.join(dataDir, `velora-before-v${String(newVersion)}.db`);
  // Left by an upgrade that failed; the database has not changed since.
  rmSync(copy, { force: true });
  database.prepare('VACUUM INTO ?').run(copy);
}
