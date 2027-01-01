import { describe, expect, it, vi } from 'vitest';

import {
  createImportSession,
  type ProblemReport,
  type RideStore,
} from '../src/logic/import-session.ts';
import { memoryResults } from './memory-results.ts';
import { makeFitFile, START, type InventedRide } from './fit-files.ts';

function memoryStore(): RideStore & { startTimes: string[] } {
  const startTimes: string[] = [];
  return {
    startTimes,
    countRides: () => startTimes.length,
    hasRideStartingAt: (startedAt) => startTimes.includes(startedAt),
    saveRide: (ride) => void startTimes.push(ride.startedAt),
  };
}

const onDay = (day: number): InventedRide => ({
  start: new Date(START.getTime() + (day - 1) * 24 * 3_600_000),
  totals: { distanceKm: 20 + day, ridingSeconds: 60 },
});
const file = (ride: InventedRide = onDay(1)) => makeFitFile(ride);
const noProblem: ProblemReport = () => {
  throw new Error('No problem was expected.');
};

const newSession = (rides: RideStore = memoryStore()) =>
  createImportSession({
    rides,
    results: memoryResults(),
    abandonAfterMs: 6000,
    onProblem: () => {
      throw new Error('No problem was expected.');
    },
  });

function startedImport(totalFiles: number, store: RideStore = memoryStore()) {
  const session = newSession(store);
  const { id } = session.start();
  session.found(id, { totalFiles, folderCount: 0, firstName: 'first.fit' });
  const send = (name: string, bytes: Buffer, nextName?: string, onProblem = noProblem) =>
    session.importFile(id, { name, nextName, bytes }, onProblem);
  return { session, id, send };
}

describe('an import', () => {
  it('starts by looking for files, without totals', () => {
    const view = newSession().start();

    expect(view).toMatchObject({
      status: 'looking',
      totalFiles: null,
      folderCount: null,
      filesRead: 0,
      currentFileName: null,
      addedCount: 0,
      newestAdded: [],
      skipped: { duplicates: 0, tooShort: 0 },
      failed: [],
      ridesInVelora: 0,
    });
  });

  it('runs once the files are found', () => {
    const session = newSession();
    const { id } = session.start();

    const view = session.found(id, { totalFiles: 2, folderCount: 1, firstName: 'a.fit' });

    expect(view).toMatchObject({
      status: 'running',
      totalFiles: 2,
      folderCount: 1,
      currentFileName: 'a.fit',
    });
  });

  it('ends at once when no file is found', () => {
    const session = newSession();
    const { id } = session.start();

    const view = session.found(id, { totalFiles: 0, folderCount: 1 });

    expect(view).toMatchObject({ status: 'finished', currentFileName: null });
  });

  it('counts each added ride and finishes with the last file', async () => {
    const { send } = startedImport(2);

    const halfway = await send('a.fit', file(onDay(1)), 'b.fit');
    const done = await send('b.fit', file(onDay(2)));

    expect(halfway).toMatchObject({ status: 'running', filesRead: 1, currentFileName: 'b.fit' });
    expect(done).toMatchObject({
      status: 'finished',
      filesRead: 2,
      currentFileName: null,
      addedCount: 2,
      ridesInVelora: 2,
    });
  });

  it('names at most 5 added rides, newest first', async () => {
    const { send } = startedImport(7);
    let view;
    for (const day of [3, 7, 1, 5, 2, 6, 4]) {
      view = await send('a.fit', file(onDay(day)), 'b.fit');
    }

    expect(view?.addedCount).toBe(7);
    expect(view?.newestAdded.map((ride) => ride.distanceKm)).toStrictEqual([27, 26, 25, 24, 23]);
    expect(view?.newestAdded[0]?.startedAt).toBe('2020-01-07T06:00:00Z');
  });

  it('skips a ride with a start time that is already saved (AC-7)', async () => {
    const store = memoryStore();
    const { send } = startedImport(2, store);

    await send('a.fit', file(), 'copy.fit');
    const view = await send('copy.fit', file());

    expect(view).toMatchObject({ addedCount: 1, skipped: { duplicates: 1, tooShort: 0 } });
    expect(store.startTimes).toHaveLength(1);
  });

  it('lists a file that cannot be read, and carries on', async () => {
    const { send } = startedImport(2);
    const problem = vi.fn();

    await send('old/broken.fit', Buffer.from('broken'), 'b.fit', problem);
    const view = await send('b.fit', file());

    expect(view).toMatchObject({
      addedCount: 1,
      filesRead: 2,
      failed: [{ name: 'old/broken.fit', reason: 'unreadable' }],
    });
    expect(problem).toHaveBeenCalledOnce();
  });

  it('lists a ride that cannot be saved, and carries on', async () => {
    const store = memoryStore();
    store.saveRide = () => {
      throw new Error('Invented full disk');
    };
    const { send } = startedImport(1, store);
    const problem = vi.fn();

    const view = await send('a.fit', file(), undefined, problem);

    expect(view).toMatchObject({
      status: 'finished',
      addedCount: 0,
      failed: [{ name: 'a.fit', reason: 'not_saved' }],
    });
    expect(problem).toHaveBeenCalledOnce();
  });
});

describe('what an import refuses', () => {
  it('a second import while one runs', () => {
    const session = newSession();
    session.start();

    expect(() => session.start()).toThrow('already running');
  });

  it('nothing once the earlier one has ended, and forgets that one', () => {
    const session = newSession();
    const { id } = session.start();
    session.found(id, { totalFiles: 0, folderCount: 1 });

    const next = session.start();

    expect(next.id).not.toBe(id);
    expect(() => session.found(id, { totalFiles: 1, folderCount: 0 })).toThrow('does not know');
  });

  it('an import it does not know', async () => {
    const session = newSession();

    await expect(
      session.importFile('unknown', { name: 'a.fit', bytes: file() }, noProblem),
    ).rejects.toThrow('does not know');
  });

  it('a file before the files are found', async () => {
    const session = newSession();
    const { id } = session.start();

    await expect(
      session.importFile(id, { name: 'a.fit', bytes: file() }, noProblem),
    ).rejects.toThrow('not listed');
  });

  it('the files being found twice', () => {
    const { session, id } = startedImport(1);

    expect(() => session.found(id, { totalFiles: 1, folderCount: 0 })).toThrow('already listed');
  });

  it('a file after the import has ended', async () => {
    const { send } = startedImport(1);
    await send('a.fit', file());

    await expect(send('b.fit', file(onDay(2)))).rejects.toThrow('has ended');
  });
});
