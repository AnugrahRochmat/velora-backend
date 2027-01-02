import { describe, expect, it } from 'vitest';

import { buildServer } from '../src/api/server.ts';
import type { Ride } from '../src/logic/ride.ts';
import { openDatabase } from '../src/storage/database.ts';
import { createResultStore } from '../src/storage/import-result.ts';
import { createRideStore } from '../src/storage/rides.ts';
import { makeTemporaryFolder, startTestServer } from './helpers.ts';
import { memoryResults } from './memory-results.ts';

const invented: Ride = {
  startedAt: '2020-01-01T06:00:00Z',
  distanceKm: 20,
  ridingSeconds: 3600,
  totalSeconds: 4000,
  averageSpeedKmh: 20,
  averageHeartRateBpm: 140,
  averageCadenceRpm: 80,
  climbingM: 100,
  shape: null,
  readings: [],
};

/** A server whose data folder already holds these rides, saved in this order. */
async function serverWith(...rides: Partial<Ride>[]) {
  const dataDir = makeTemporaryFolder();
  const database = openDatabase(dataDir);
  const store = createRideStore(database, dataDir);
  for (const ride of rides) {
    store.saveRide({ ...invented, ...ride }, Buffer.from('original'), 'a.fit');
  }
  database.close();
  return startTestServer(makeTemporaryFolder(), dataDir);
}

describe('GET /api/rides', () => {
  it('answers an empty list when there are no rides', async () => {
    const server = await serverWith();

    const response = await server.inject('/api/rides');

    expect(response.statusCode).toBe(200);
    expect(response.json()).toStrictEqual({ rides: [] });
  });

  it('lists every ride newest first, whatever the order of import (AC-1)', async () => {
    const server = await serverWith(
      { startedAt: '2020-05-01T06:00:00Z' },
      { startedAt: '2019-12-31T23:59:59Z' },
      { startedAt: '2020-05-01T18:00:00Z' },
    );

    const response = await server.inject('/api/rides');

    const { rides } = response.json<{ rides: { startedAt: string }[] }>();
    expect(rides.map((ride) => ride.startedAt)).toStrictEqual([
      '2020-05-01T18:00:00Z',
      '2020-05-01T06:00:00Z',
      '2019-12-31T23:59:59Z',
    ]);
  });

  it('sends each value as shown, halves up (AC-2)', async () => {
    const server = await serverWith({
      distanceKm: 22.45,
      ridingSeconds: 3191.5,
      averageSpeedKmh: 25.35,
      averageHeartRateBpm: 144.5,
      averageCadenceRpm: 80.5,
      climbingM: 109.5,
    });

    const response = await server.inject('/api/rides');

    expect(response.json()).toStrictEqual({
      rides: [
        {
          id: 1,
          startedAt: '2020-01-01T06:00:00Z',
          distanceKm: 22.5,
          ridingSeconds: 3192,
          averageSpeedKmh: 25.4,
          averageHeartRateBpm: 145,
          averageCadenceRpm: 81,
          climbingM: 110,
          shape: null,
        },
      ],
    });
  });

  it('sends the shape that was saved with the ride (AC-4)', async () => {
    const shape = {
      reliefM: 28.5,
      points: [
        { distanceShare: 0, aboveLowestM: 4 },
        { distanceShare: 0.523, aboveLowestM: 28.5 },
        { distanceShare: 1, aboveLowestM: 0 },
      ],
    };
    const server = await serverWith({ shape });

    const response = await server.inject('/api/rides');

    expect(response.json<{ rides: unknown[] }>().rides[0]).toMatchObject({ shape });
  });

  it('sends null for what was not recorded, never 0 (AC-3)', async () => {
    const server = await serverWith({
      averageSpeedKmh: null,
      averageHeartRateBpm: null,
      averageCadenceRpm: null,
      climbingM: null,
    });

    const response = await server.inject('/api/rides');

    expect(response.json<{ rides: unknown[] }>().rides[0]).toMatchObject({
      averageSpeedKmh: null,
      averageHeartRateBpm: null,
      averageCadenceRpm: null,
      climbingM: null,
      shape: null,
    });
  });

  it('keeps a recorded 0 as 0', async () => {
    const server = await serverWith({ climbingM: 0 });

    const response = await server.inject('/api/rides');

    expect(response.json<{ rides: unknown[] }>().rides[0]).toMatchObject({ climbingM: 0 });
  });

  it('leaves the saved values as they were', async () => {
    const dataDir = makeTemporaryFolder();
    const database = openDatabase(dataDir);
    createRideStore(database, dataDir).saveRide(
      { ...invented, distanceKm: 22.45 },
      Buffer.from('original'),
      'a.fit',
    );
    const server = await startTestServer(makeTemporaryFolder(), dataDir);

    await server.inject('/api/rides');

    expect(database.prepare('SELECT distance_km FROM rides').pluck().get()).toBe(22.45);
    database.close();
  });

  it('answers 500 in plain words when the rides cannot be read', async () => {
    const dataDir = makeTemporaryFolder();
    const database = openDatabase(dataDir);
    const server = await buildServer({
      frontendDir: makeTemporaryFolder(),
      logger: false,
      port: 80,
      rideStore: createRideStore(database, dataDir),
      resultStore: createResultStore(database),
      abandonAfterMs: 1000,
    });
    database.close();

    const response = await server.inject('/api/rides');
    await server.close();

    expect(response.statusCode).toBe(500);
    expect(response.json()).toStrictEqual({ message: 'Something went wrong in Velora.' });
  });
});

describe('the distance of an added ride in an import', () => {
  it('is rounded for a result saved before the update, and stays saved as it was', async () => {
    const dataDir = makeTemporaryFolder();
    const database = openDatabase(dataDir);
    const results = memoryResults();
    results.saved = {
      isSeen: false,
      import: {
        id: 'invented',
        status: 'finished',
        totalFiles: 1,
        folderCount: 0,
        filesRead: 1,
        currentFileName: null,
        addedCount: 1,
        newestAdded: [{ startedAt: '2020-01-01T06:00:00Z', distanceKm: 22.45 }],
        skipped: { duplicates: 0, tooShort: 0 },
        failed: [],
      },
    };
    const server = await buildServer({
      frontendDir: makeTemporaryFolder(),
      logger: false,
      port: 80,
      rideStore: createRideStore(database, dataDir),
      resultStore: results,
      abandonAfterMs: 1000,
    });

    const response = await server.inject('/api/imports/current');
    await server.close();
    database.close();

    expect(response.json()).toMatchObject({ import: { newestAdded: [{ distanceKm: 22.5 }] } });
    expect(results.saved.import.newestAdded).toMatchObject([{ distanceKm: 22.45 }]);
  });
});
