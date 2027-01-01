// Which files are skipped or not imported, and why (AC-7, AC-8, AC-15).
import { describe, expect, it } from 'vitest';

import { createImportSession, type RideStore } from '../src/logic/import-session.ts';
import { everySecond, makeFitFile, START, type InventedRide } from './fit-files.ts';
import { memoryResults } from './memory-results.ts';

const RUNNING = 1;
const CYCLING = 2;
const FITNESS_EQUIPMENT = 4;
const TRAINING = 10;
const WALKING = 11;
const E_BIKING = 21;
const UNKNOWN_SPORT = 200;
const ALL_SPORTS = 254;
const SPIN = 5;
const INDOOR_CYCLING = 6;
const SETTINGS_FILE = 2;
const COURSE_FILE = 6;

function memoryStore(): RideStore & { startTimes: string[] } {
  const startTimes: string[] = [];
  return {
    startTimes,
    countRides: () => startTimes.length,
    hasRideStartingAt: (startedAt) => startTimes.includes(startedAt),
    saveRide: (ride) => void startTimes.push(ride.startedAt),
  };
}

const ride = (changes: InventedRide = {}) =>
  makeFitFile({ totals: { distanceKm: 20, ridingSeconds: 60 }, ...changes });

const ofKm = (distanceKm: number, changes: InventedRide = {}) =>
  ride({ totals: { distanceKm, ridingSeconds: 60 }, ...changes });

/** Imports the files in one go and returns the ended import. */
async function importFiles(files: [name: string, bytes: Buffer][], store = memoryStore()) {
  const session = createImportSession({
    rides: store,
    results: memoryResults(),
    abandonAfterMs: 6000,
    onProblem: () => {
      throw new Error('No problem was expected.');
    },
  });
  const { id } = session.start();
  session.found(id, { totalFiles: files.length, folderCount: 0, firstName: files[0]?.[0] });
  for (const [index, [name, bytes]] of files.entries()) {
    const nextName = files[index + 1]?.[0];
    await session.importFile(id, { name, nextName, bytes }, () => undefined);
  }
  return session.get(id);
}

const damaged = () => {
  const bytes = Buffer.from(ride());
  bytes.writeUInt8((bytes.at(-1) ?? 0) ^ 0xff, bytes.length - 1);
  return bytes;
};

describe('a file that cannot be imported (AC-8)', () => {
  it.each([
    ['a photo', 'holiday.jpg', Buffer.from('invented'), 'not_fit'],
    ['a ride under another name', 'ride.fit.txt', ride(), 'not_fit'],
    ['an empty file', 'a.fit', Buffer.alloc(0), 'cut_short'],
    ['a copy that stopped inside the header', 'a.fit', ride().subarray(0, 9), 'cut_short'],
    ['a copy that stopped inside the data', 'a.fit', ride().subarray(0, 40), 'cut_short'],
    ['a copy without its last byte', 'a.fit', ride().subarray(0, -1), 'cut_short'],
    ['a wrong checksum', 'a.fit', damaged(), 'unreadable'],
    ['text named .fit', 'a.fit', Buffer.from('invented, not a ride'), 'unreadable'],
    ['a route', 'a.fit', ride({ fileType: COURSE_FILE }), 'no_ride'],
    ['a settings file', 'a.fit', ride({ fileType: SETTINGS_FILE, totals: null }), 'no_ride'],
    ['an activity with nothing recorded', 'a.fit', makeFitFile({ totals: null }), 'no_ride'],
    ['a run', 'a.fit', ride({ sport: RUNNING }), 'not_a_ride'],
    ['a short walk, not skipped', 'a.fit', ofKm(0.4, { sport: WALKING }), 'not_a_ride'],
    ['training that is not cycling', 'a.fit', ride({ sport: TRAINING }), 'not_a_ride'],
  ])('%s is listed as %s', async (_situation, name, bytes, reason) => {
    const view = await importFiles([[name, bytes]]);

    expect(view.failed).toStrictEqual([{ name, reason }]);
    expect(view).toMatchObject({ status: 'finished', filesRead: 1, addedCount: 0 });
    expect(view.skipped).toStrictEqual({ duplicates: 0, tooShort: 0 });
  });

  it('does not stop the other files', async () => {
    const view = await importFiles([
      ['old/broken.fit', Buffer.from('invented, not a ride')],
      ['B.FIT', ride()],
    ]);

    expect(view).toMatchObject({ addedCount: 1, filesRead: 2 });
    expect(view.failed).toHaveLength(1);
  });
});

describe('what counts as a ride', () => {
  it.each([
    ['cycling', { sport: CYCLING }],
    ['an e-bike ride', { sport: E_BIKING }],
    ['a generic sport', { sport: 0 }],
    ['no sport', { sport: null }],
    ['indoor cycling', { sport: FITNESS_EQUIPMENT, subSport: INDOOR_CYCLING }],
    ['a spin class', { sport: FITNESS_EQUIPMENT, subSport: SPIN }],
    ['a sport number the FIT library does not know', { sport: UNKNOWN_SPORT }],
    ['a sport only named "all"', { sport: ALL_SPORTS }],
    ['readings without a session', { totals: null, readings: everySecond(2, { distanceKm: 5 }) }],
  ])('%s is added', async (_situation, changes) => {
    const view = await importFiles([['a.fit', ride(changes)]]);

    expect(view).toMatchObject({ addedCount: 1, failed: [] });
  });
});

describe('a recording under 1 km (AC-15)', () => {
  it('is skipped as too short, and no ride is saved', async () => {
    const store = memoryStore();

    const view = await importFiles([['a.fit', ofKm(0.99)]], store);

    expect(view).toMatchObject({ addedCount: 0, failed: [] });
    expect(view.skipped).toStrictEqual({ duplicates: 0, tooShort: 1 });
    expect(store.startTimes).toHaveLength(0);
  });

  it('is skipped also with a sport number the FIT library does not know', async () => {
    const view = await importFiles([['a.fit', ofKm(0.5, { sport: UNKNOWN_SPORT })]]);

    expect(view.skipped).toStrictEqual({ duplicates: 0, tooShort: 1 });
  });

  it('is not one whose total is 0 while its readings show more', async () => {
    const readings = [
      { at: 0, distanceKm: 0 },
      { at: 60, distanceKm: 20 },
    ];

    const view = await importFiles([['a.fit', ofKm(0, { readings })]]);

    expect(view).toMatchObject({ addedCount: 1, newestAdded: [{ distanceKm: 20 }] });
  });

  it('is one with a total of 0 and no distance anywhere else', async () => {
    const view = await importFiles([['a.fit', ofKm(0, { readings: everySecond(3) })]]);

    expect(view.skipped).toStrictEqual({ duplicates: 0, tooShort: 1 });
  });

  it('is added at exactly 1 km', async () => {
    const view = await importFiles([['a.fit', ofKm(1)]]);

    expect(view.addedCount).toBe(1);
  });

  it('is too short both times when it appears twice', async () => {
    const view = await importFiles([
      ['a.fit', ofKm(0.5)],
      ['b.fit', ofKm(0.5)],
    ]);

    expect(view.skipped).toStrictEqual({ duplicates: 0, tooShort: 2 });
  });

  it('is too short even when a ride with that start is saved', async () => {
    const view = await importFiles([
      ['a.fit', ride()],
      ['b.fit', ofKm(0.5)],
    ]);

    expect(view.skipped).toStrictEqual({ duplicates: 0, tooShort: 1 });
  });
});

describe('the same ride again (AC-7)', () => {
  it('within one import is added once and skipped once', async () => {
    const view = await importFiles([
      ['a.fit', ride()],
      ['copy.fit', ride()],
    ]);

    expect(view).toMatchObject({ addedCount: 1, skipped: { duplicates: 1, tooShort: 0 } });
  });

  it('one second later is another ride', async () => {
    const view = await importFiles([
      ['a.fit', ride()],
      ['b.fit', ride({ start: new Date(START.getTime() + 1000) })],
    ]);

    expect(view.addedCount).toBe(2);
  });
});
