// Over a real socket: only that shows what closing a tab does.
import { get, type ClientRequest, type IncomingMessage } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { setTimeout as wait } from 'node:timers/promises';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import type { Import } from '../src/logic/import.ts';
import { everySecond, makeFitFile, START } from './fit-files.ts';
import { makeTemporaryFolder, startTestServer } from './helpers.ts';

const WAIT_MS = 200;

async function listening(dataDir = makeTemporaryFolder()) {
  const server = await startTestServer(makeTemporaryFolder(), dataDir, 80, WAIT_MS);
  await server.listen({ host: '127.0.0.1', port: 0 });
  return server;
}

type Server = Awaited<ReturnType<typeof listening>>;

interface Connection {
  request: ClientRequest;
  response: IncomingMessage;
}

/** What the browser's EventSource does. */
async function connect(server: Server, id: string): Promise<Connection> {
  const { port } = server.server.address() as AddressInfo;
  const request = get({
    host: '127.0.0.1',
    port,
    path: `/api/imports/${id}/connection`,
    headers: { host: 'localhost' },
  });
  onTestFinished(() => void request.destroy());
  // Breaking the connection on purpose is not a failure.
  request.on('error', () => undefined);
  const [response] = (await once(request, 'response')) as [IncomingMessage];
  response.on('error', () => undefined);
  return { request, response };
}

const post = (server: Server, url: string, payload?: object) =>
  server.inject({ method: 'POST', url, ...(payload ? { payload } : {}) });

const sendFile = (server: Server, id: string, query: string, payload: Buffer) =>
  server.inject({
    method: 'POST',
    url: `/api/imports/${id}/files?${query}`,
    headers: { 'content-type': 'application/octet-stream' },
    payload,
  });

async function startRunning(server: Server, totalFiles = 2) {
  const started = await post(server, '/api/imports', {});
  const { id } = started.json<{ import: Import }>().import;
  await post(server, `/api/imports/${id}/found`, {
    totalFiles,
    folderCount: 0,
    firstName: 'a.fit',
  });
  return id;
}

const read = async (server: Server, url: string) =>
  (await server.inject({ url })).json<{ import: Import | null }>().import;

const current = (server: Server) => read(server, '/api/imports/current');

const rideAt = (hour: number) =>
  makeFitFile({
    start: new Date(START.getTime() + hour * 3_600_000),
    readings: everySecond(5),
    totals: { distanceKm: 20, ridingSeconds: 5 },
  });

describe('the connection over a real socket', () => {
  it('answers at once with an event stream and stays open', async () => {
    const server = await listening();
    const { response } = await connect(server, await startRunning(server));

    await wait(WAIT_MS * 2);

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('text/event-stream');
    expect(response.complete).toBe(false);
    expect(await current(server)).toMatchObject({ status: 'running' });
  });

  it('ends the import when the tab is closed, and a new one can start (AC-13)', async () => {
    const server = await listening();
    const id = await startRunning(server);
    const { request } = await connect(server, id);
    await sendFile(server, id, 'name=a.fit&nextName=b.fit', rideAt(0));

    request.destroy();

    await vi.waitFor(async () => {
      expect(await current(server)).toMatchObject({ id, status: 'stopped', addedCount: 1 });
    });
    expect((await post(server, '/api/imports', {})).statusCode).toBe(201);
  });

  it('is closed by Velora when the import finishes', async () => {
    const server = await listening();
    const id = await startRunning(server, 1);
    const { response } = await connect(server, id);
    response.resume();
    const closed = once(response, 'end');

    await sendFile(server, id, 'name=a.fit', rideAt(0));

    await closed;
    expect(response.complete).toBe(true);
  });

  it('answers 204 for an import that is not running', async () => {
    const server = await listening();
    const id = await startRunning(server, 0);

    const ended = await server.inject({ url: `/api/imports/${id}/connection` });
    const unknown = await server.inject({ url: '/api/imports/unknown/connection' });

    expect([ended.statusCode, unknown.statusCode]).toStrictEqual([204, 204]);
    expect(ended.body).toBe('');
  });

  it('does not keep Velora from stopping', async () => {
    const server = await listening();
    const { response } = await connect(server, await startRunning(server));
    response.resume();

    await server.close();
  });
});

describe('the result over the API', () => {
  it('is null before an import, and after it has been seen', async () => {
    const server = await listening();
    expect(await current(server)).toBeNull();
    const id = await startRunning(server, 0);
    expect(await current(server)).toMatchObject({ id, status: 'finished' });

    const seen = await post(server, `/api/imports/${id}/seen`);

    expect(seen.statusCode).toBe(200);
    expect(seen.json()).toMatchObject({ import: { id } });
    expect(await current(server)).toBeNull();
    expect(await read(server, `/api/imports/${id}`)).toMatchObject({ id });
  });

  it('answers 404 for an unknown import', async () => {
    const server = await listening();

    const byId = await server.inject({ url: '/api/imports/unknown' });
    const seen = await post(server, '/api/imports/unknown/seen');

    expect([byId.statusCode, seen.statusCode]).toStrictEqual([404, 404]);
  });

  it('is kept over a restart, until it has been seen (AC-4)', async () => {
    const dataDir = makeTemporaryFolder();
    const first = await listening(dataDir);
    const id = await startRunning(first, 1);
    await sendFile(first, id, 'name=a.fit', rideAt(0));
    await first.close();

    const second = await listening(dataDir);

    expect(await current(second)).toMatchObject({ id, status: 'finished', ridesInVelora: 1 });
    await post(second, `/api/imports/${id}/seen`);
    await second.close();
    expect(await current(await listening(dataDir))).toBeNull();
  });

  it('is not there after Velora stopped mid-import; the same files give each ride once (AC-13)', async () => {
    const dataDir = makeTemporaryFolder();
    const first = await listening(dataDir);
    const id = await startRunning(first);
    await connect(first, id);
    await sendFile(first, id, 'name=a.fit&nextName=b.fit', rideAt(0));
    await first.close();

    const second = await listening(dataDir);
    expect(await current(second)).toBeNull();
    const next = await startRunning(second);
    await sendFile(second, next, 'name=a.fit&nextName=b.fit', rideAt(0));
    await sendFile(second, next, 'name=b.fit', rideAt(1));

    expect(await current(second)).toMatchObject({
      addedCount: 1,
      skipped: { duplicates: 1 },
      ridesInVelora: 2,
    });
  });
});
