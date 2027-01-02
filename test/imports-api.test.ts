import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import type { Import } from '../src/logic/import.ts';
import { everySecond, makeFitFile, START } from './fit-files.ts';
import { makeTemporaryFolder, startTestServer } from './helpers.ts';

type Server = Awaited<ReturnType<typeof startTestServer>>;

const OCTETS = { 'content-type': 'application/octet-stream' };
const UNKNOWN_ID = '2f0c6a1e-0000-4000-8000-000000000000';

async function start(server: Server): Promise<Import> {
  const response = await server.inject({ method: 'POST', url: '/api/imports', payload: {} });
  expect(response.statusCode).toBe(201);
  return response.json<{ import: Import }>().import;
}

const found = (server: Server, id: string, payload: object) =>
  server.inject({ method: 'POST', url: `/api/imports/${id}/found`, payload });

const send = (server: Server, id: string, query: string, payload: Buffer) =>
  server.inject({
    method: 'POST',
    url: `/api/imports/${id}/files?${query}`,
    headers: OCTETS,
    payload,
  });

async function startRunning(server: Server, totalFiles = 1) {
  const { id } = await start(server);
  await found(server, id, { totalFiles, folderCount: 0, firstName: 'a.fit' });
  return id;
}

const rideFile = makeFitFile({
  readings: everySecond(5, { heartRate: 120, cadence: 80 }),
  totals: { distanceKm: 20.5, ridingSeconds: 5 },
});

describe('importing over the API', () => {
  it('saves the ride and its original byte for byte (AC-12)', async () => {
    const dataDir = makeTemporaryFolder();
    const server = await startTestServer(makeTemporaryFolder(), dataDir);
    const id = await startRunning(server, 2);

    await send(server, id, 'name=a.fit&nextName=sub%2Fb.fit', rideFile);
    const response = await send(server, id, 'name=sub%2Fb.fit', Buffer.from('broken'));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toStrictEqual({
      import: {
        id,
        status: 'finished',
        totalFiles: 2,
        folderCount: 0,
        filesRead: 2,
        currentFileName: null,
        addedCount: 1,
        newestAdded: [{ startedAt: '2020-01-01T06:00:00Z', distanceKm: 20.5 }],
        skipped: { duplicates: 0, tooShort: 0 },
        failed: [{ name: 'sub/b.fit', reason: 'unreadable' }],
        ridesInVelora: 1,
      },
    });
    const originals = path.join(dataDir, 'originals');
    expect(readdirSync(originals)).toHaveLength(1);
    const [original = ''] = readdirSync(originals);
    expect(readFileSync(path.join(originals, original))).toStrictEqual(rideFile);
  });

  it('sends a distance of 22.45 km as 22.5, as the ride list does', async () => {
    const server = await startTestServer(makeTemporaryFolder());
    const halfway = makeFitFile({ totals: { distanceKm: 22.45, ridingSeconds: 3600 } });

    const imported = await send(server, await startRunning(server), 'name=a.fit', halfway);
    const listed = await server.inject('/api/rides');

    expect(imported.json()).toMatchObject({ import: { newestAdded: [{ distanceKm: 22.5 }] } });
    expect(listed.json()).toMatchObject({ rides: [{ distanceKm: 22.5 }] });
  });

  it('skips the same ride in a later import, also under another name', async () => {
    const server = await startTestServer(makeTemporaryFolder());
    await send(server, await startRunning(server), 'name=a.fit', rideFile);

    const response = await send(server, await startRunning(server), 'name=z.fit', rideFile);

    expect(response.json()).toMatchObject({
      import: { addedCount: 0, skipped: { duplicates: 1 }, ridesInVelora: 1 },
    });
  });

  it('adds each of several rides', async () => {
    const server = await startTestServer(makeTemporaryFolder());
    const later = makeFitFile({
      start: new Date(START.getTime() + 3_600_000),
      totals: { distanceKm: 30 },
    });
    const id = await startRunning(server, 2);

    await send(server, id, 'name=a.fit&nextName=b.fit', rideFile);
    const response = await send(server, id, 'name=b.fit', later);

    expect(response.json()).toMatchObject({ import: { addedCount: 2, ridesInVelora: 2 } });
  });

  it('ends at once when no files are found', async () => {
    const server = await startTestServer(makeTemporaryFolder());
    const { id } = await start(server);

    const response = await found(server, id, { totalFiles: 0, folderCount: 1 });

    expect(response.json()).toMatchObject({ import: { status: 'finished', totalFiles: 0 } });
  });
});

const notSent = (server: Server, id: string, payload: object) =>
  server.inject({ method: 'POST', url: `/api/imports/${id}/files/not-sent`, payload });

describe('a file the browser does not send', () => {
  it.each(['not_fit', 'unreachable', 'unreadable'])('is listed as %s', async (reason) => {
    const server = await startTestServer(makeTemporaryFolder());
    const id = await startRunning(server, 2);

    const halfway = await notSent(server, id, { name: 'a.fit', reason, nextName: 'b.fit' });
    const done = await notSent(server, id, { name: 'b.fit', reason });

    expect(halfway.statusCode).toBe(200);
    expect(halfway.json()).toMatchObject({
      import: { status: 'running', filesRead: 1, currentFileName: 'b.fit' },
    });
    expect(done.json()).toMatchObject({
      import: {
        status: 'finished',
        filesRead: 2,
        failed: [
          { name: 'a.fit', reason },
          { name: 'b.fit', reason },
        ],
      },
    });
  });

  it('is refused with 404, 409 or 400 as the request is wrong', async () => {
    const server = await startTestServer(makeTemporaryFolder());
    const file = { name: 'a.fit', reason: 'unreachable' };

    const unknown = await notSent(server, UNKNOWN_ID, file);
    const { id } = await start(server);
    const notListed = await notSent(server, id, file);
    await found(server, id, { totalFiles: 1, folderCount: 0, firstName: 'a.fit' });
    const wrongReason = await notSent(server, id, { name: 'a.fit', reason: 'not_saved' });
    await notSent(server, id, file);
    const ended = await notSent(server, id, file);

    const answers = [unknown, notListed, wrongReason, ended];
    expect(answers.map((answer) => answer.statusCode)).toStrictEqual([404, 409, 400, 409]);
  });
});

describe('what the import API refuses', () => {
  it('a second import while one runs, with 409', async () => {
    const server = await startTestServer(makeTemporaryFolder());
    await start(server);

    const response = await server.inject({ method: 'POST', url: '/api/imports', payload: {} });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toStrictEqual({ message: 'An import is already running.' });
  });

  it('an unknown import, with 404', async () => {
    const server = await startTestServer(makeTemporaryFolder());

    const listed = await found(server, UNKNOWN_ID, { totalFiles: 1, folderCount: 0 });
    const sent = await send(server, UNKNOWN_ID, 'name=a.fit', rideFile);

    expect([listed.statusCode, sent.statusCode]).toStrictEqual([404, 404]);
    expect(sent.json()).toStrictEqual({ message: 'Velora does not know this import.' });
  });

  it('a file for an import that has ended, with 409', async () => {
    const server = await startTestServer(makeTemporaryFolder());
    const id = await startRunning(server);
    await send(server, id, 'name=a.fit', rideFile);

    const response = await send(server, id, 'name=a.fit', rideFile);

    expect(response.statusCode).toBe(409);
    expect(response.json()).toStrictEqual({ message: 'This import has ended.' });
  });

  it('a file over 50 MB, with 413, and takes one of exactly 50 MB', async () => {
    const server = await startTestServer(makeTemporaryFolder());
    const id = await startRunning(server, 2);

    const tooLarge = await send(server, id, 'name=a.fit', Buffer.alloc(52_428_801));
    const atLimit = await send(server, id, 'name=a.fit', Buffer.alloc(52_428_800));

    expect(tooLarge.statusCode).toBe(413);
    expect(tooLarge.json()).toStrictEqual({ message: 'This file is larger than 50 MB.' });
    expect(atLimit.statusCode).toBe(200);
  });

  it('a file sent as something other than bytes, with 415', async () => {
    const server = await startTestServer(makeTemporaryFolder());
    const id = await startRunning(server);

    const response = await server.inject({
      method: 'POST',
      url: `/api/imports/${id}/files?name=a.fit`,
      payload: { not: 'bytes' },
    });

    expect(response.statusCode).toBe(415);
  });

  it.each([
    ['a file without a name', `/api/imports/${UNKNOWN_ID}/files`, undefined],
    ['a negative count', `/api/imports/${UNKNOWN_ID}/found`, { totalFiles: -1, folderCount: 0 }],
    ['a missing count', `/api/imports/${UNKNOWN_ID}/found`, { totalFiles: 1 }],
    ['a start without a body', '/api/imports', undefined],
  ])('%s, with 400', async (_name, url, payload) => {
    const server = await startTestServer(makeTemporaryFolder());

    const response = await server.inject({
      method: 'POST',
      url,
      ...(payload ? { payload } : { headers: OCTETS }),
    });

    expect([400, 415]).toContain(response.statusCode);
  });
});

describe('the Host check', () => {
  it.each(['localhost:4680', '127.0.0.1:4680', 'LOCALHOST:4680'])('answers %s', async (host) => {
    const server = await startTestServer(makeTemporaryFolder(), makeTemporaryFolder(), 4680);

    const response = await server.inject({ url: '/api/health', headers: { host } });

    expect(response.statusCode).toBe(200);
  });

  it.each([
    'velora.example:4680',
    'localhost:4681',
    'localhost',
    '127.0.0.1.example:4680',
    '[::1]:4680',
  ])('refuses %s, for every address', async (host) => {
    const server = await startTestServer(makeTemporaryFolder(), makeTemporaryFolder(), 4680);

    for (const url of ['/api/health', '/', '/api/imports']) {
      const response = await server.inject({ url, headers: { host } });

      expect(response.statusCode).toBe(403);
      expect(response.json()).toStrictEqual({
        message: 'Velora only answers requests made to this computer.',
      });
    }
  });
});
