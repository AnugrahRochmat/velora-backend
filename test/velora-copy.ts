import { execFileSync, fork } from 'node:child_process';
import { cpSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { onTestFinished } from 'vitest';

import { makeTemporaryFolder, writeInventedFrontend } from './helpers.ts';

const backendDir = path.resolve(import.meta.dirname, '..');
const outsideWorld = pathToFileURL(path.join(import.meta.dirname, 'outside-world.js')).href;

/**
 * A temporary Velora folder: the real backend code beside an invented frontend,
 * so a start finds everything from where its files are, as on the user's computer.
 */
export async function makeVeloraCopy({ hasPackages = true, hasFrontend = true } = {}) {
  const root = makeTemporaryFolder();
  const backend = path.join(root, 'backend');
  mkdirSync(backend);
  cpSync(path.join(backendDir, 'src'), path.join(backend, 'src'), { recursive: true });
  cpSync(path.join(backendDir, 'package.json'), path.join(backend, 'package.json'));
  if (hasPackages) {
    symlinkSync(
      path.join(backendDir, 'node_modules'),
      path.join(backend, 'node_modules'),
      'junction',
    );
  }
  if (hasFrontend) {
    writeInventedFrontend(path.join(root, 'frontend', 'dist'));
  }
  const port = await findFreePort();
  const env: Record<string, string> = {
    PORT: String(port),
    DATA_DIR: path.join(root, 'data'),
    DEV_DATA_DIR: path.join(root, 'data-dev'),
    LOG_LEVEL: 'warn',
  };
  return { root, backend, port, env, address: `http://127.0.0.1:${String(port)}` };
}

export type VeloraCopy = Awaited<ReturnType<typeof makeVeloraCopy>>;

/** Starts the copy as a real process, from a folder that has nothing to do with it. */
export function startCopy(copy: VeloraCopy, env: Record<string, string> = {}, args: string[] = []) {
  const child = fork(path.join(copy.backend, 'src', 'launch.js'), args, {
    cwd: makeTemporaryFolder(),
    env: { ...process.env, ...copy.env, ...env },
    execArgv: ['--import', outsideWorld],
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  const output = { window: '', errors: '', opened: [] as string[][] };
  child.stdout?.on('data', (chunk: Buffer) => (output.window += chunk.toString()));
  child.stderr?.on('data', (chunk: Buffer) => (output.errors += chunk.toString()));
  child.on('message', (message: { opened: string[] }) => output.opened.push(message.opened));
  const exitCode = new Promise<number | null>((resolve) => child.on('close', resolve));
  onTestFinished(async () => {
    child.kill();
    await exitCode;
  });
  return { child, output, exitCode };
}

/** Makes the folder a repository on `develop` with everything in it committed. */
export function makeRepository(folder: string): void {
  writeFileSync(path.join(folder, '.gitignore'), 'node_modules\ndist\n');
  const git = (...args: string[]) => {
    const identity = ['-c', 'user.name=Invented', '-c', 'user.email=invented@example.com'];
    execFileSync('git', ['-C', folder, ...identity, ...args], { stdio: 'ignore' });
  };
  git('init', '--initial-branch=develop');
  git('add', '.');
  git('commit', '--no-gpg-sign', '-m', 'Invented');
}

export async function findFreePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  await new Promise((resolve) => server.close(resolve));
  if (address === null || typeof address === 'string') {
    throw new Error('No free port found.');
  }
  return address.port;
}
