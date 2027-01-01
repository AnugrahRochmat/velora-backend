// What happens when the database or the log cannot be written, as on a full disk.
import { mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { buildServer } from '../src/api/server.ts';
import { ABANDONED_IMPORT_MS } from '../src/config.ts';
import type { Import } from '../src/logic/import.ts';
import { openDatabase } from '../src/storage/database.ts';
import { createResultStore } from '../src/storage/import-result.ts';
import { createLogFile } from '../src/storage/log-file.ts';
import { createRideStore } from '../src/storage/rides.ts';
import { makeFitFile, START } from './fit-files.ts';
import { makeTemporaryFolder } from './helpers.ts';

/** A server whose database can be told to refuse every write. */
async function startServer(dataDir = makeTemporaryFolder()) {
  const database = openDatabase(dataDir);
  const server = await buildServer({
    frontendDir: makeTemporaryFolder(),
    logger: false,
    port: 80,
    rideStore: createRideStore(database, dataDir),
    resultStore: createResultStore(database),
    abandonAfterMs: ABANDONED_IMPORT_MS,
  });
  const stop = async () => {
    await server.close();
    database.close();
  };
  const post = (url: string, payload: object = {}) =>
    server.inject({ method: 'POST', url, payload });
  const current = async () =>
    (await server.inject('/api/imports/current')).json<{ import: Import | null }>().import;
  const send = (id: string, bytes: Buffer) =>
    server.inject({
      method: 'POST',
      url: `/api/imports/${id}/files?name=a.fit`,
      headers: { 'content-type': 'application/octet-stream' },
      payload: bytes,
    });
  const importOne = async (bytes: Buffer) => {
    const started = await post('/api/imports');
    const { id } = started.json<{ import: Import }>().import;
    await post(`/api/imports/${id}/found`, { totalFiles: 1, folderCount: 0, firstName: 'a.fit' });
    const ended = await send(id, bytes);
    return { id, startStatus: started.statusCode, ended: ended.json<{ import: Import }>().import };
  };
  const refuseWrites = (refuse = true) => database.pragma(`query_only = ${refuse ? 'ON' : 'OFF'}`);
  return { dataDir, post, current, importOne, refuseWrites, stop };
}

const ride = (day: number) =>
  makeFitFile({
    start: new Date(START.getTime() + day * 24 * 3_600_000),
    totals: { distanceKm: 20 },
  });

describe('when the database refuses every write', () => {
  it('an import still starts, and each new ride ends as not saved', async () => {
    const velora = await startServer();
    await velora.importOne(ride(1));
    velora.refuseWrites();

    const { startStatus, ended } = await velora.importOne(ride(2));

    expect(startStatus).toBe(201);
    expect(ended).toMatchObject({
      status: 'finished',
      addedCount: 0,
      failed: [{ name: 'a.fit', reason: 'not_saved' }],
      ridesInVelora: 1,
    });
    await velora.stop();
  });

  it('a result marked seen does not come back while Velora runs', async () => {
    const velora = await startServer();
    velora.refuseWrites();
    const { id } = await velora.importOne(ride(1));
    expect(await velora.current()).toMatchObject({ id });

    const seen = await velora.post(`/api/imports/${id}/seen`);

    expect(seen.statusCode).toBe(200);
    expect(await velora.current()).toBeNull();
    await velora.stop();
  });

  it('a mark that could not be saved shows the result once more after a restart', async () => {
    const velora = await startServer();
    const { id } = await velora.importOne(ride(1));
    velora.refuseWrites();
    await velora.post(`/api/imports/${id}/seen`);
    await velora.stop();

    const later = await startServer(velora.dataDir);
    later.refuseWrites();

    expect(await later.current()).toMatchObject({ id });
    await later.post(`/api/imports/${id}/seen`);
    expect(await later.current()).toBeNull();
    await later.stop();
  });

  it('an old result that could not be deleted is replaced once writing works', async () => {
    const velora = await startServer();
    await velora.importOne(ride(1));
    velora.refuseWrites();
    const started = await velora.post('/api/imports');
    const { id } = started.json<{ import: Import }>().import;
    velora.refuseWrites(false);
    await velora.post(`/api/imports/${id}/found`, { totalFiles: 0, folderCount: 1 });
    await velora.stop();

    const later = await startServer(velora.dataDir);

    expect(await later.current()).toMatchObject({ id });
    await later.stop();
  });
});

describe('the log file', () => {
  it('that cannot be written does not stop Velora, and the window says so', () => {
    const logFile = path.join(makeTemporaryFolder(), 'velora.log');
    mkdirSync(logFile);
    const shown = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    createLogFile(logFile).write('{"msg":"invented"}\n');

    expect(shown).toHaveBeenCalledWith('{"msg":"invented"}');
    expect(shown).toHaveBeenCalledWith(expect.stringContaining('EISDIR'));
    expect(readdirSync(logFile)).toHaveLength(0);
    shown.mockRestore();
  });
});
