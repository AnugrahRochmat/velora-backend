import Database from 'better-sqlite3';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';

import type { Ride } from '../src/logic/ride.ts';
import { DataTooNewError, openDatabase, SCHEMA_STEPS } from '../src/storage/database.ts';
import { createResultStore } from '../src/storage/import-result.ts';
import { createRideStore } from '../src/storage/rides.ts';
import { makeTemporaryFolder, saveRideWithoutShape } from './helpers.ts';

const ride: Ride = {
  startedAt: '2020-01-01T06:00:00Z',
  distanceKm: 20.5,
  ridingSeconds: 3600,
  totalSeconds: 4000,
  averageSpeedKmh: 20.5,
  averageHeartRateBpm: null,
  averageCadenceRpm: null,
  climbingM: null,
  shape: null,
  readings: [
    {
      secondsFromStart: 0,
      latitude: null,
      longitude: null,
      altitudeM: null,
      speedKmh: 20,
      heartRateBpm: null,
      cadenceRpm: null,
    },
  ],
};

function open(dataDir: string, steps?: string[]) {
  const database = openDatabase(dataDir, steps);
  onTestFinished(() => {
    database.close();
  });
  return database;
}

describe('saved rides', () => {
  it('are still there after a restart, with what was not recorded empty', () => {
    const dataDir = makeTemporaryFolder();
    const first = open(dataDir);
    createRideStore(first, dataDir).saveRide(ride, Buffer.from('original'), 'a.fit');
    first.close();

    const database = open(dataDir);

    expect(createRideStore(database, dataDir).countRides()).toBe(1);
    expect(database.prepare('SELECT * FROM rides').get()).toMatchObject({
      started_at: '2020-01-01T06:00:00Z',
      distance_km: 20.5,
      riding_seconds: 3600,
      total_seconds: 4000,
      avg_speed_kmh: 20.5,
      avg_heart_rate_bpm: null,
      avg_cadence_rpm: null,
      climbing_m: null,
      source_file_name: 'a.fit',
      original_file: 'originals/2020-01-01T06-00-00Z.fit',
    });
    expect(database.prepare('SELECT * FROM readings').all()).toMatchObject([
      { seconds_from_start: 0, latitude: null, speed_kmh: 20, heart_rate_bpm: null },
    ]);
  });

  it('are found again by their start time', () => {
    const dataDir = makeTemporaryFolder();
    const store = createRideStore(open(dataDir), dataDir);
    store.saveRide(ride, Buffer.from('original'), 'a.fit');

    expect(store.hasRideStartingAt(ride.startedAt)).toBe(true);
    expect(store.hasRideStartingAt('2020-01-01T06:00:01Z')).toBe(false);
  });

  it('keep the original byte for byte, and leave no temporary file (AC-12)', () => {
    const dataDir = makeTemporaryFolder();
    const bytes = Buffer.from([0, 1, 2, 253, 254, 255]);

    createRideStore(open(dataDir), dataDir).saveRide(ride, bytes, 'a.fit');

    const folder = path.join(dataDir, 'originals');
    expect(readdirSync(folder)).toStrictEqual(['2020-01-01T06-00-00Z.fit']);
    expect(readFileSync(path.join(folder, '2020-01-01T06-00-00Z.fit'))).toStrictEqual(bytes);
  });

  it('replace a file left behind by a cut off import, which no ride uses (AC-13)', () => {
    const dataDir = makeTemporaryFolder();
    const store = createRideStore(open(dataDir), dataDir);
    store.saveRide({ ...ride, startedAt: '2019-01-01T00:00:00Z' }, Buffer.from('x'), 'x.fit');
    const leftover = path.join(dataDir, 'originals', '2020-01-01T06-00-00Z.fit');
    writeFileSync(leftover, 'half');

    store.saveRide(ride, Buffer.from('whole'), 'a.fit');

    expect(readFileSync(leftover, 'utf8')).toBe('whole');
  });

  it('are not saved at all when a reading cannot be saved', () => {
    const dataDir = makeTemporaryFolder();
    const store = createRideStore(open(dataDir), dataDir);
    const broken = {
      ...ride,
      readings: ride.readings.map((reading) => ({ ...reading, secondsFromStart: NaN })),
    };

    expect(() => {
      store.saveRide(broken, Buffer.from('x'), 'a.fit');
    }).toThrow();

    expect(store.countRides()).toBe(0);
  });
});

describe('the kept import result', () => {
  const result = {
    import: {
      id: 'invented',
      status: 'stopped' as const,
      totalFiles: 2,
      folderCount: 0,
      filesRead: 1,
      currentFileName: null,
      addedCount: 1,
      newestAdded: [{ startedAt: '2020-01-01T06:00:00Z', distanceKm: 20.5 }],
      skipped: { duplicates: 0, tooShort: 0 },
      failed: [],
    },
    isSeen: false,
  };

  it('is at most one, is there after a restart, and can be deleted', () => {
    const dataDir = makeTemporaryFolder();
    const first = open(dataDir);
    createResultStore(first).saveResult(result);
    createResultStore(first).saveResult({ ...result, isSeen: true });
    first.close();

    const store = createResultStore(open(dataDir));

    expect(store.savedResult()).toStrictEqual({ ...result, isSeen: true });
    store.deleteResult();
    expect(store.savedResult()).toBeUndefined();
  });

  it('gets its table when the first version is upgraded, and the rides stay', () => {
    const dataDir = makeTemporaryFolder();
    const before = open(dataDir, SCHEMA_STEPS.slice(0, 1));
    saveRideWithoutShape(before, { ...ride, originalFile: 'originals/a.fit' });
    before.close();

    const database = open(dataDir);

    expect(createRideStore(database, dataDir).countRides()).toBe(1);
    expect(createResultStore(database).savedResult()).toBeUndefined();
    expect(existsSync(path.join(dataDir, 'velora-before-v3.db'))).toBe(true);
  });
});

describe('database versions', () => {
  const first = 'CREATE TABLE things (name TEXT)';
  const second = 'ALTER TABLE things ADD COLUMN size INTEGER';
  const copy = (dataDir: string) => path.join(dataDir, 'velora-before-v2.db');

  it('makes a new database without a copy', () => {
    const dataDir = makeTemporaryFolder();

    const database = open(dataDir, [first, second]);

    expect(database.pragma('user_version', { simple: true })).toBe(2);
    expect(existsSync(copy(dataDir))).toBe(false);
  });

  it('copies the database before upgrading it, and keeps what is in it', () => {
    const dataDir = makeTemporaryFolder();
    const before = open(dataDir, [first]);
    before.prepare("INSERT INTO things VALUES ('kept')").run();
    before.close();

    const database = open(dataDir, [first, second]);

    expect(database.prepare('SELECT * FROM things').all()).toStrictEqual([
      { name: 'kept', size: null },
    ]);
    const saved = new Database(copy(dataDir), { readonly: true });
    onTestFinished(() => {
      saved.close();
    });
    expect(saved.pragma('user_version', { simple: true })).toBe(1);
    expect(saved.prepare('SELECT * FROM things').all()).toStrictEqual([{ name: 'kept' }]);
  });

  it('leaves the database as it was when an upgrade step fails', () => {
    const dataDir = makeTemporaryFolder();
    open(dataDir, [first]).close();

    expect(() => openDatabase(dataDir, [first, second, 'NOT SQL'])).toThrow();

    expect(open(dataDir, [first]).pragma('user_version', { simple: true })).toBe(1);
  });

  it('refuses a database made by a newer version, and does not change it', () => {
    const dataDir = makeTemporaryFolder();
    open(dataDir, [first, second]).close();
    const file = path.join(dataDir, 'velora.db');
    const before = readFileSync(file);

    expect(() => openDatabase(dataDir, [first])).toThrow(DataTooNewError);

    expect(readFileSync(file)).toStrictEqual(before);
  });
});
