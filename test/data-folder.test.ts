import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { prepareDataFolder } from '../src/storage/data-folder.ts';
import { makeTemporaryFolder } from './helpers.ts';

const LOG = 'velora.log';

describe('data folder', () => {
  it('is created when it is missing, including the folders above it', () => {
    const dataDir = path.join(makeTemporaryFolder(), 'velora', 'data');

    prepareDataFolder(dataDir, LOG);

    expect(existsSync(dataDir)).toBe(true);
  });

  it('keeps what is in the log and leaves no test file behind', () => {
    const dataDir = makeTemporaryFolder();
    writeFileSync(path.join(dataDir, LOG), 'earlier line\n');

    prepareDataFolder(dataDir, LOG);

    expect(readFileSync(path.join(dataDir, LOG), 'utf8')).toBe('earlier line\n');
    expect(readdirSync(dataDir)).toStrictEqual([LOG]);
  });

  it('fails when a file is where the folder should be', () => {
    const dataDir = path.join(makeTemporaryFolder(), 'data');
    writeFileSync(dataDir, '');

    expect(() => {
      prepareDataFolder(dataDir, LOG);
    }).toThrow();
  });

  it('fails when the log is read-only', () => {
    const dataDir = makeTemporaryFolder();
    writeFileSync(path.join(dataDir, LOG), '', { mode: 0o444 });

    expect(() => {
      prepareDataFolder(dataDir, LOG);
    }).toThrow();
  });
});
