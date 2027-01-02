import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type RequestListener } from 'node:http';
import { createServer as createSilentServer, type Server } from 'node:net';
import path from 'node:path';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import * as texts from '../src/logic/window-texts.js';
import { openDatabase, SCHEMA_STEPS } from '../src/storage/database.ts';
import { saveRideWithoutShape } from './helpers.ts';
import { makeRepository, makeVeloraCopy, startCopy, type VeloraCopy } from './velora-copy.ts';

const WAIT = { timeout: 15_000, interval: 50 };
// Real processes, and a second start waits 5 seconds by design.
vi.setConfig({ testTimeout: 30_000 });

async function startAndWaitUntilRunning(copy: VeloraCopy, args: string[] = []) {
  const velora = startCopy(copy, {}, args);
  await vi.waitFor(() => {
    expect(velora.output.window).toContain('Ctrl+C.');
    expect(velora.output.opened).toHaveLength(1);
  }, WAIT);
  return velora;
}

async function occupy(server: Server, port: number, host: string): Promise<void> {
  await new Promise<void>((resolve) => server.listen(port, host, resolve));
  onTestFinished(() => void server.close());
}

const isAnswering = (address: string) =>
  fetch(`${address}/api/health`).then(
    () => true,
    () => false,
  );

describe('a start that works', () => {
  it('serves Velora, says so and opens the browser', async () => {
    const copy = await makeVeloraCopy();

    const velora = await startAndWaitUntilRunning(copy);

    expect(velora.output.window).toBe(`${texts.STARTING}\n${texts.running(copy.address)}\n`);
    expect(velora.output.opened).toStrictEqual([['cmd', '/c', 'start', copy.address]]);
    expect(await isAnswering(copy.address)).toBe(true);
  });

  it('takes its settings from the .env beside its files', async () => {
    const copy = await makeVeloraCopy();
    const { PORT, ...env } = copy.env;
    writeFileSync(path.join(copy.backend, '.env'), `PORT=${String(PORT)}\n`);

    const velora = await startAndWaitUntilRunning({ ...copy, env });

    expect(velora.output.window).toContain(copy.address);
  });

  it.each(['SIGINT', 'SIGHUP'])('stops cleanly and silently on %s', async (signal) => {
    const copy = await makeVeloraCopy();
    const velora = await startAndWaitUntilRunning(copy);
    const windowBefore = velora.output.window;
    // Like an open browser tab, this keeps a connection to Velora.
    await fetch(`${copy.address}/api/health`);

    velora.child.send(signal);

    expect(await velora.exitCode).toBe(0);
    expect(velora.output.window).toBe(windowBefore);
    expect(velora.output.errors).toBe('');
    expect(await isAnswering(copy.address)).toBe(false);
  });

  it('shows the error, not a start failure, when it crashes later', async () => {
    const velora = await startAndWaitUntilRunning(await makeVeloraCopy());

    velora.child.send('crash');

    expect(await velora.exitCode).toBe(1);
    expect(velora.output.errors).toContain('Invented crash');
    expect(velora.output.window + velora.output.errors).not.toContain("couldn't start");
  });
});

const dataIn = (copy: VeloraCopy, folder: string) =>
  existsSync(path.join(copy.root, folder, 'velora.db'));

/** The copy with both its repositories, as the guard sees the real ones. */
async function makeRepositories() {
  const copy = await makeVeloraCopy();
  const frontend = path.join(copy.root, 'frontend');
  writeFileSync(path.join(frontend, 'README.md'), 'invented');
  makeRepository(copy.backend);
  makeRepository(frontend);
  return copy;
}

describe('the data folder of a start', () => {
  it('is the development one without the switch', async () => {
    const copy = await makeVeloraCopy();

    await startAndWaitUntilRunning(copy);

    expect(dataIn(copy, 'data-dev')).toBe(true);
    expect(existsSync(path.join(copy.root, 'data'))).toBe(false);
  });

  it('is the real one with the switch, when the code is finished', async () => {
    const copy = await makeRepositories();

    await startAndWaitUntilRunning(copy, ['--real-rides']);

    expect(dataIn(copy, 'data')).toBe(true);
    expect(existsSync(path.join(copy.root, 'data-dev'))).toBe(false);
  });

  it.each(['backend', 'frontend'])(
    'is not opened with the switch while the %s has a changed file',
    async (repository) => {
      const copy = await makeRepositories();
      writeFileSync(path.join(copy.root, repository, 'unfinished.txt'), '');

      const velora = startCopy(copy, {}, ['--real-rides']);

      expect(await velora.exitCode).toBe(1);
      expect(velora.output.window).toContain(texts.UNFINISHED_CODE);
      expect(existsSync(path.join(copy.root, 'data'))).toBe(false);
    },
  );

  it('is not opened with the switch when the code cannot be checked', async () => {
    const copy = await makeVeloraCopy();

    const velora = startCopy(copy, {}, ['--real-rides']);

    expect(await velora.exitCode).toBe(1);
    expect(velora.output.window).toContain(texts.UNFINISHED_CODE);
    expect(velora.output.errors).not.toBe('');
  });

  it('says that the data was saved by a newer version', async () => {
    const copy = await makeVeloraCopy();
    const newerSteps = [...SCHEMA_STEPS, 'SELECT 1'];
    openDatabase(path.join(copy.root, 'data-dev'), newerSteps).close();

    const velora = startCopy(copy);

    expect(await velora.exitCode).toBe(1);
    expect(velora.output.window).toContain(texts.NEWER_DATA);
    expect(velora.output.opened).toStrictEqual([]);
  });
});

describe('a start after the update', () => {
  it('has made the missing shapes before it answers, and logs a missing original', async () => {
    const copy = await makeVeloraCopy();
    const dataDir = path.join(copy.root, 'data-dev');
    const before = openDatabase(dataDir, SCHEMA_STEPS.slice(0, 2));
    const ride = { startedAt: '2020-01-01T06:00:00Z', distanceKm: 10, originalFile: 'gone.fit' };
    saveRideWithoutShape(before, ride, [
      [0, 100],
      [60, 110],
    ]);
    before.close();

    await startAndWaitUntilRunning(copy);

    const response = await fetch(`${copy.address}/api/rides`);
    expect(await response.json()).toMatchObject({ rides: [{ shape: { reliefM: 10 } }] });
    expect(readFileSync(path.join(dataDir, 'velora.log'), 'utf8')).toContain('gone.fit');
  });
});

describe('a second start', () => {
  it('opens the running Velora and closes by itself after 5 seconds', async () => {
    const copy = await makeVeloraCopy();
    await startAndWaitUntilRunning(copy);
    const startedAt = Date.now();

    const second = startCopy(copy);

    expect(await second.exitCode).toBe(0);
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(5000);
    expect(second.output.window).toBe(`${texts.STARTING}\n${texts.ALREADY_RUNNING}\n`);
    expect(second.output.opened).toStrictEqual([['cmd', '/c', 'start', copy.address]]);
  });
});

describe('a stop before Velora is running', () => {
  it('closes a second start at once, without a failure', async () => {
    const copy = await makeVeloraCopy();
    await startAndWaitUntilRunning(copy);
    const second = startCopy(copy);
    await vi.waitFor(() => {
      expect(second.output.opened).toHaveLength(1);
    }, WAIT);
    const stoppedAt = Date.now();

    second.child.send('SIGINT');

    expect(await second.exitCode).toBe(0);
    expect(Date.now() - stoppedAt).toBeLessThan(4000);
  });
});

describe('a start that cannot work', () => {
  async function expectFailure(velora: ReturnType<typeof startCopy>, sentence: string) {
    expect(await velora.exitCode).toBe(1);
    expect(velora.output.window).toContain(sentence);
    expect(velora.output.opened).toStrictEqual([]);
  }

  const otherProgram: RequestListener = (_request, response) => response.end('something else');

  it.each(['127.0.0.1', '0.0.0.0'])(
    'says the address is taken by a program listening on %s',
    async (host) => {
      const copy = await makeVeloraCopy();
      await occupy(createServer(otherProgram), copy.port, host);

      await expectFailure(startCopy(copy), texts.addressTaken(copy.address));
    },
  );

  it('says the address is taken by a program that never answers', async () => {
    const copy = await makeVeloraCopy();
    await occupy(createSilentServer(), copy.port, '127.0.0.1');

    await expectFailure(startCopy(copy), texts.addressTaken(copy.address));
  });

  it('says it cannot save files in the data folder', async () => {
    const copy = await makeVeloraCopy();
    const dataDir = path.join(copy.root, 'a-file');
    writeFileSync(dataDir, '');

    await expectFailure(startCopy(copy, { DEV_DATA_DIR: dataDir }), texts.cannotSaveFiles(dataDir));
  });

  it('says it is not set up when the built frontend is missing', async () => {
    const copy = await makeVeloraCopy({ hasFrontend: false });

    await expectFailure(startCopy(copy), texts.NOT_SET_UP);
  });

  it('says it is not set up when the packages are missing', async () => {
    const copy = await makeVeloraCopy({ hasPackages: false });

    await expectFailure(startCopy(copy), texts.NOT_SET_UP);
  });

  it('says it is not set up on a Node that is too old', async () => {
    const velora = startCopy(await makeVeloraCopy(), { TEST_NODE_VERSION: '24.12.0' });

    await expectFailure(velora, texts.NOT_SET_UP);
    expect(velora.output.window).toBe(`${texts.NOT_SET_UP}\n`);
  });

  it('shows the details of any other reason', async () => {
    const velora = startCopy(await makeVeloraCopy(), { LOG_LEVEL: 'loud' });

    await expectFailure(velora, texts.UNEXPECTED_PROBLEM);
    expect(velora.output.errors).toContain('LOG_LEVEL in .env must be one of');
  });
});
