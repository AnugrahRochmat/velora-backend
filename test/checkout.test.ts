import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { readCheckout } from '../src/system/git.ts';
import { makeTemporaryFolder } from './helpers.ts';
import { makeRepository } from './velora-copy.ts';

describe('what is checked out', () => {
  it('is the branch, with no changes after a commit', () => {
    const folder = makeTemporaryFolder();
    writeFileSync(path.join(folder, 'a.txt'), 'a');
    makeRepository(folder);

    expect(readCheckout(folder)).toStrictEqual({ branch: 'develop', hasChanges: false });
  });

  it.each(['a.txt', 'new.txt'])('has changes when %s is changed or new', (name) => {
    const folder = makeTemporaryFolder();
    writeFileSync(path.join(folder, 'a.txt'), 'a');
    makeRepository(folder);

    writeFileSync(path.join(folder, name), 'b');

    expect(readCheckout(folder).hasChanges).toBe(true);
  });

  it('names a work branch', () => {
    const folder = makeTemporaryFolder();
    writeFileSync(path.join(folder, 'a.txt'), 'a');
    makeRepository(folder);
    execFileSync('git', ['-C', folder, 'switch', '-c', 'feature/x'], { stdio: 'ignore' });

    expect(readCheckout(folder).branch).toBe('feature/x');
  });

  it('cannot be told for a folder that is not a repository', () => {
    expect(() => readCheckout(makeTemporaryFolder())).toThrow();
  });
});
