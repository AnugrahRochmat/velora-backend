import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { onTestFinished } from 'vitest';

import { buildServer } from '../src/api/server.ts';

export const START_PAGE = '<!doctype html><title>Invented start page</title>';

/** A temporary folder that is removed when the test ends. */
export function makeTemporaryFolder(): string {
  const folder = mkdtempSync(path.join(tmpdir(), 'velora-test-'));
  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });
  return folder;
}

/** A small invented stand-in for `frontend/dist`. */
export function writeInventedFrontend(folder: string): void {
  mkdirSync(path.join(folder, 'assets'), { recursive: true });
  writeFileSync(path.join(folder, 'index.html'), START_PAGE);
  writeFileSync(path.join(folder, 'assets', 'app.js'), 'export {};');
}

export async function startTestServer(frontendDir: string) {
  const server = await buildServer({ frontendDir, logger: false });
  onTestFinished(() => server.close());
  return server;
}
