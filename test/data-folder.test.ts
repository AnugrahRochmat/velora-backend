import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { createDataFolder } from '../src/storage/data-folder.ts';
import { makeTemporaryFolder } from './helpers.ts';

describe('data folder', () => {
  it('is created when it is missing, including the folders above it', () => {
    const dataDir = path.join(makeTemporaryFolder(), 'velora', 'data');

    createDataFolder(dataDir);

    expect(existsSync(dataDir)).toBe(true);
  });

  it('is left as it is when it already exists', () => {
    const dataDir = makeTemporaryFolder();

    expect(() => {
      createDataFolder(dataDir);
    }).not.toThrow();
  });
});
