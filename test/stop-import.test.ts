import { describe, expect, it, vi } from 'vitest';

import { createImportSession, type RideStore } from '../src/logic/import-session.ts';
import type { Import } from '../src/logic/import.ts';
import { makeFitFile, START } from './fit-files.ts';
import { makeTemporaryFolder, startTestServer } from './helpers.ts';
import { memoryResults } from './memory-results.ts';

const rideOnDay = (day: number) =>
  makeFitFile({
    start: new Date(START.getTime() + (day - 1) * 24 * 3_600_000),
    totals: { distanceKm: 20, ridingSeconds: 60 },
  });

function memoryStore(): RideStore {
  const startTimes: string[] = [];
  return {
    countRides: () => startTimes.length,
    hasRideStartingAt: (startedAt) => startTimes.includes(startedAt),
    saveRide: (ride) => void startTimes.push(ride.startedAt),
  };
}

function newSession(results = memoryResults()) {
  return createImportSession({
    rides: memoryStore(),
    results,
    abandonAfterMs: 6000,
    onProblem: () => {
      throw new Error('No problem was expected.');
    },
  });
}

/** An import of three files, the first still to be sent. */
function runningImport(results = memoryResults()) {
  const session = newSession(results);
  const { id } = session.start();
  session.found(id, { totalFiles: 3, folderCount: 0, firstName: '1.fit' });
  const send = (day: number, nextName?: string) =>
    session.importFile(
      id,
      { name: `${String(day)}.fit`, nextName, bytes: rideOnDay(day) },
      () => undefined,
    );
  return { session, id, send };
}

describe('stopping an import (AC-5)', () => {
  it('keeps what was added, and says how many files were read', async () => {
    const { session, id, send } = runningImport();
    await send(1, '2.fit');

    const view = session.stop(id);

    expect(view).toMatchObject({
      status: 'stopped',
      totalFiles: 3,
      filesRead: 1,
      currentFileName: null,
      addedCount: 1,
      ridesInVelora: 1,
    });
    expect(session.current()).toStrictEqual(view);
  });

  it('also while still looking for files, without any numbers', () => {
    const session = newSession();
    const { id } = session.start();

    const view = session.stop(id);

    expect(view).toMatchObject({ status: 'stopped', totalFiles: null, filesRead: 0 });
    expect(() => session.found(id, { totalFiles: 1, folderCount: 0 })).toThrow('has ended');
  });

  it('takes no more files', async () => {
    const { session, id, send } = runningImport();
    session.stop(id);

    await expect(send(1, '2.fit')).rejects.toThrow('has ended');
    expect(() => session.notSent(id, { name: '1.fit', reason: 'unreachable' })).toThrow(
      'has ended',
    );
    expect(session.get(id)).toMatchObject({ filesRead: 0, addedCount: 0, failed: [] });
  });

  it('does not add a file that was still being read', async () => {
    const { session, id, send } = runningImport();

    const sending = send(1, '2.fit');
    session.stop(id);

    await expect(sending).rejects.toThrow('has ended');
    expect(session.get(id)).toMatchObject({ addedCount: 0, ridesInVelora: 0 });
  });

  it('closes the connection of its tab, and no countdown follows', () => {
    const { session, id } = runningImport();
    const end = vi.fn();
    session.connect(id, end);

    session.stop(id);

    expect(end).toHaveBeenCalledOnce();
    expect(session.connect(id, end)).toBeUndefined();
  });

  it('lets the same files add the rest in a new import', async () => {
    const { session, id, send } = runningImport();
    await send(1, '2.fit');
    session.stop(id);

    const next = session.start();
    session.found(next.id, { totalFiles: 2, folderCount: 0, firstName: '1.fit' });
    await session.importFile(
      next.id,
      { name: '1.fit', nextName: '2.fit', bytes: rideOnDay(1) },
      () => undefined,
    );
    const view = await session.importFile(
      next.id,
      { name: '2.fit', bytes: rideOnDay(2) },
      () => undefined,
    );

    expect(view).toMatchObject({ addedCount: 1, skipped: { duplicates: 1 }, ridesInVelora: 2 });
  });
});

describe('stopping an import that has ended', () => {
  it('leaves a finished import finished', async () => {
    const { session, id, send } = runningImport();
    await send(1, '2.fit');
    await send(2, '3.fit');
    const done = await send(3);

    expect(session.stop(id)).toStrictEqual(done);
  });

  it('does not bring back a result that was seen', () => {
    const results = memoryResults();
    const { session, id } = runningImport(results);
    session.stop(id);
    session.seen(id);

    session.stop(id);

    expect(session.current()).toBeNull();
    expect(results.saved?.isSeen).toBe(true);
  });

  it('refuses an unknown import', () => {
    expect(() => newSession().stop('unknown')).toThrow('does not know');
  });
});

describe('stopping over the API', () => {
  type Server = Awaited<ReturnType<typeof startTestServer>>;
  const post = (server: Server, url: string, payload?: object) =>
    server.inject({ method: 'POST', url, ...(payload ? { payload } : {}) });
  const send = (server: Server, id: string, query: string, payload: Buffer) =>
    server.inject({
      method: 'POST',
      url: `/api/imports/${id}/files?${query}`,
      headers: { 'content-type': 'application/octet-stream' },
      payload,
    });

  it('answers with the stopped import, and later files get 409', async () => {
    const server = await startTestServer(makeTemporaryFolder());
    const started = await post(server, '/api/imports', {});
    const { id } = started.json<{ import: Import }>().import;
    await post(server, `/api/imports/${id}/found`, {
      totalFiles: 2,
      folderCount: 0,
      firstName: '1.fit',
    });
    await send(server, id, 'name=1.fit&nextName=2.fit', rideOnDay(1));

    const stopped = await post(server, `/api/imports/${id}/stop`);
    const late = await send(server, id, 'name=2.fit', rideOnDay(2));
    const again = await post(server, `/api/imports/${id}/stop`);

    expect(stopped.statusCode).toBe(200);
    expect(stopped.json()).toMatchObject({
      import: { status: 'stopped', filesRead: 1, addedCount: 1, ridesInVelora: 1 },
    });
    expect(late.statusCode).toBe(409);
    expect(late.json()).toStrictEqual({ message: 'This import has ended.' });
    expect(again.json()).toStrictEqual(stopped.json());
  });

  it('answers 404 for an unknown import', async () => {
    const server = await startTestServer(makeTemporaryFolder());

    const response = await post(server, '/api/imports/unknown/stop');

    expect(response.statusCode).toBe(404);
    expect(response.json()).toStrictEqual({ message: 'Velora does not know this import.' });
  });
});
