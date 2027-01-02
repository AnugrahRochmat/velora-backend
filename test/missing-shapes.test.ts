import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { makeMissingShapes } from '../src/logic/missing-shapes.ts';
import { readRide } from '../src/logic/read-fit-file.ts';
import { openDatabase, SCHEMA_STEPS } from '../src/storage/database.ts';
import { createRideStore } from '../src/storage/rides.ts';
import { makeTemporaryFolder, saveRideWithoutShape } from './helpers.ts';
import { makeFitFile } from './fit-files.ts';

const ORIGINAL = 'originals/2020-01-01T06-00-00Z.fit';

/** 10 s riding, a pause of 80 s, 10 s riding, climbing all the time. */
const pausedRide = makeFitFile({
  readings: [
    { at: 0, altitudeM: 100 },
    { at: 10, altitudeM: 110 },
    { at: 90, altitudeM: 110 },
    { at: 100, altitudeM: 120 },
  ],
  pauses: [[10, 90]],
  totals: { distanceKm: 10 },
});

const savedElevation: [number, number][] = [
  [0, 100],
  [10, 110],
  [90, 110],
  [100, 120],
];

/** A version 2 database with one ride, then upgraded as a start does. */
function upgraded(original?: Buffer, elevation = savedElevation) {
  const dataDir = makeTemporaryFolder();
  const before = openDatabase(dataDir, SCHEMA_STEPS.slice(0, 2));
  const ride = { startedAt: '2020-01-01T06:00:00Z', distanceKm: 10, originalFile: ORIGINAL };
  saveRideWithoutShape(before, ride, elevation);
  before.close();
  if (original) {
    mkdirSync(path.join(dataDir, 'originals'));
    writeFileSync(path.join(dataDir, ORIGINAL), original);
  }
  const database = openDatabase(dataDir);
  onTestFinished(() => {
    database.close();
  });
  const store = createRideStore(database, dataDir);
  const saved = () => database.prepare('SELECT shape FROM rides').pluck().get();
  return { dataDir, database, store, saved };
}

const sharesOf = (shape: unknown) =>
  (JSON.parse(String(shape)) as { points: { distanceShare: number }[] }).points.map(
    (point) => point.distanceShare,
  );

describe('rides imported before shapes existed', () => {
  it('get the same shape as a new import, from their original', async () => {
    const { dataDir, store, saved } = upgraded(pausedRide);
    const warn = vi.fn();

    await makeMissingShapes(store, warn);

    expect(JSON.parse(String(saved()))).toStrictEqual((await readRide(pausedRide)).shape);
    expect(sharesOf(saved())).toStrictEqual([0, 0.5, 1]);
    expect(warn).not.toHaveBeenCalled();
    expect(existsSync(path.join(dataDir, 'velora-before-v3.db'))).toBe(true);
  });

  it.each([
    ['is missing', undefined],
    ['cannot be read', Buffer.from('not a ride file')],
    ['was cut short', pausedRide.subarray(0, pausedRide.length - 20)],
  ])('get it from the saved readings, pause left in, when the original %s', async (_, file) => {
    const { store, saved } = upgraded(file);
    const warn = vi.fn();

    await makeMissingShapes(store, warn);

    expect(sharesOf(saved())).toStrictEqual([0, 0.1, 0.9, 1]);
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.any(Error),
      expect.stringContaining(ORIGINAL),
    );
  });

  it('are marked as having none without elevation, and are not looked at again', async () => {
    const { store, saved } = upgraded(undefined, []);

    await makeMissingShapes(store, vi.fn());

    expect(saved()).toBe('null');
    expect(store.ridesWithoutShape()).toStrictEqual([]);
    expect(store.ridesNewestFirst()[0]?.shape).toBeNull();
  });

  it('stay as they are on the next start', async () => {
    const { store, saved } = upgraded(pausedRide);
    await makeMissingShapes(store, vi.fn());
    const first = saved();
    const originalOf = vi.spyOn(store, 'originalOf');

    await makeMissingShapes(store, vi.fn());

    expect(originalOf).not.toHaveBeenCalled();
    expect(saved()).toBe(first);
  });

  it('keep everything else that was saved', async () => {
    const { database, store } = upgraded(pausedRide);
    const everything = () => [
      database.prepare('SELECT id, started_at, distance_km, original_file FROM rides').all(),
      database.prepare('SELECT * FROM readings').all(),
    ];
    const before = everything();

    await makeMissingShapes(store, vi.fn());

    expect(everything()).toStrictEqual(before);
  });
});
