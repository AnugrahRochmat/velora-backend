import {
  closeSync,
  fsyncSync,
  mkdirSync,
  openSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const FOLDER = 'originals';

/**
 * Keeps the received bytes unchanged (AC-12) and returns the path inside the
 * data folder. Written beside its place, flushed, then renamed, so a file with
 * this name is always whole.
 */
export function saveOriginal(dataDir: string, startedAt: string, bytes: Buffer): string {
  // Windows allows no colon in a file name.
  const name = `${startedAt.replaceAll(':', '-')}.fit`;
  const folder = path.join(dataDir, FOLDER);
  mkdirSync(folder, { recursive: true });
  const temporary = path.join(folder, `${name}.tmp`);
  try {
    writeAndFlush(temporary, bytes);
    renameSync(temporary, path.join(folder, name));
  } catch (error) {
    cleanUpAfter(error, () => {
      rmSync(temporary, { force: true });
    });
    throw error;
  }
  return `${FOLDER}/${name}`;
}

function writeAndFlush(filePath: string, bytes: Buffer): void {
  const file = openSync(filePath, 'w');
  try {
    writeFileSync(file, bytes);
    fsyncSync(file);
  } finally {
    closeSync(file);
  }
}

/** Takes the path that saveOriginal returned. */
export function readOriginal(dataDir: string, originalFile: string): Promise<Buffer> {
  return readFile(path.join(dataDir, originalFile));
}

/** Takes the path that saveOriginal returned. */
export function removeOriginal(dataDir: string, originalFile: string): void {
  rmSync(path.join(dataDir, originalFile), { force: true });
}

/**
 * Removes what a failed write left. The first error stays the one to report; a
 * failure to clean up goes with it as its cause, so that the log has both.
 */
export function cleanUpAfter(error: unknown, cleanUp: () => void): void {
  try {
    cleanUp();
  } catch (cleanUpError) {
    if (error instanceof Error) {
      error.cause ??= cleanUpError;
    }
  }
}
