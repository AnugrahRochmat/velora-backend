// A ride that cannot be saved leaves no file behind, and takes no saved ride's original.
import * as fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import type { Ride } from '../src/logic/ride.ts';
import { openDatabase } from '../src/storage/database.ts';
import { createRideStore } from '../src/storage/rides.ts';
import { makeTemporaryFolder } from './helpers.ts';

/** The file actions that fail, as on a full disk; the others really happen. */
const failing = vi.hoisted(() => new Set<string>());

vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof fs>();
  const mayFail =
    <Arguments extends unknown[], Result>(name: string, action: (...given: Arguments) => Result) =>
    (...given: Arguments): Result => {
      if (failing.has(name)) {
        throw new Error(`invented failure of ${name}`);
      }
      return action(...given);
    };
  return {
    ...real,
    fsyncSync: mayFail('fsyncSync', real.fsyncSync),
    rmSync: mayFail('rmSync', real.rmSync),
  };
});

afterEach(() => {
  failing.clear();
});

const ride: Ride = {
  startedAt: '2020-01-01T06:00:00Z',
  distanceKm: 20,
  ridingSeconds: 60,
  totalSeconds: 60,
  averageSpeedKmh: null,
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
      speedKmh: null,
      heartRateBpm: null,
      cadenceRpm: null,
    },
  ],
};

/** The database refuses a reading without its second. */
const unsavable: Ride = {
  ...ride,
  readings: ride.readings.map((reading) => ({ ...reading, secondsFromStart: NaN })),
};

const NAME = '2020-01-01T06-00-00Z.fit';

function makeStore() {
  const dataDir = makeTemporaryFolder();
  const database = openDatabase(dataDir);
  onTestFinished(() => {
    database.close();
  });
  const folder = path.join(dataDir, 'originals');
  const store = createRideStore(database, dataDir);
  const save = (which: Ride, bytes = 'original') => {
    store.saveRide(which, Buffer.from(bytes), 'a.fit');
  };
  return { folder, store, save, files: () => fs.readdirSync(folder) };
}

describe('when a ride cannot be saved', () => {
  it('the original just written is removed', () => {
    const { save, files, store } = makeStore();

    expect(() => {
      save(unsavable);
    }).toThrow('NOT NULL');

    expect(files()).toStrictEqual([]);
    expect(store.countRides()).toBe(0);
  });

  it('an original left by a cut off import is removed too, as no ride uses it', () => {
    const { save, files, folder } = makeStore();
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder, NAME), 'original');

    expect(() => {
      save(unsavable);
    }).toThrow();

    expect(files()).toStrictEqual([]);
  });

  it('the original of a saved ride with that start stays', () => {
    const { save, folder, store } = makeStore();
    save(ride);

    expect(() => {
      save(ride);
    }).toThrow('UNIQUE');

    expect(fs.readFileSync(path.join(folder, NAME), 'utf8')).toBe('original');
    expect(store.countRides()).toBe(1);
  });

  it('the first error is reported, also when the original cannot be removed', () => {
    const { save } = makeStore();
    failing.add('rmSync');

    expect(() => {
      save(unsavable);
    }).toThrow(
      expect.objectContaining({
        message: expect.stringContaining('NOT NULL') as string,
        cause: new Error('invented failure of rmSync'),
      }) as Error,
    );
  });
});

describe('when writing the original fails', () => {
  it('no .tmp file is left, and no ride is saved', () => {
    const { save, files, store } = makeStore();
    failing.add('fsyncSync');

    expect(() => {
      save(ride);
    }).toThrow('invented failure of fsyncSync');

    expect(files()).toStrictEqual([]);
    expect(store.countRides()).toBe(0);
  });

  it('no .tmp file is left when it cannot be put in its place', () => {
    const { save, files, folder } = makeStore();
    // A folder that holds something cannot be replaced by a file.
    fs.mkdirSync(path.join(folder, NAME, 'inside'), { recursive: true });

    expect(() => {
      save(ride);
    }).toThrow('rename');

    expect(files()).toStrictEqual([NAME]);
  });

  it('the first error is reported, also when the .tmp file cannot be removed', () => {
    const { save } = makeStore();
    failing.add('fsyncSync').add('rmSync');

    expect(() => {
      save(ride);
    }).toThrow('invented failure of fsyncSync');
  });

  it('an original already there is not touched', () => {
    const { save, files, folder } = makeStore();
    save(ride);
    failing.add('fsyncSync');

    expect(() => {
      save(ride, 'other bytes');
    }).toThrow();

    expect(files()).toStrictEqual([NAME]);
    expect(fs.readFileSync(path.join(folder, NAME), 'utf8')).toBe('original');
  });
});
