import { closeSync, fsyncSync, mkdirSync, openSync, renameSync, writeFileSync } from 'node:fs';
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
  const file = openSync(temporary, 'w');
  try {
    writeFileSync(file, bytes);
    fsyncSync(file);
  } finally {
    closeSync(file);
  }
  renameSync(temporary, path.join(folder, name));
  return `${FOLDER}/${name}`;
}
