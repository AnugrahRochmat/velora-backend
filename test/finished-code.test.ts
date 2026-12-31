import { describe, expect, it } from 'vitest';

import { isFinishedCode } from '../src/logic/finished-code.ts';

const clean = (branch: string) => ({ branch, hasChanges: false });

describe('finished code, the only code that opens real rides', () => {
  it.each([
    ['develop', 'develop'],
    ['main', 'main'],
    ['main', 'develop'],
  ])('is %s beside %s, with nothing changed', (backend, frontend) => {
    expect(isFinishedCode([clean(backend), clean(frontend)])).toBe(true);
  });

  it.each(['feature/VEL-TSK-1-x', 'fix/VEL-TSK-2-y', 'HEAD'])('is not %s', (branch) => {
    expect(isFinishedCode([clean('develop'), clean(branch)])).toBe(false);
  });

  it('is not develop with a changed file', () => {
    expect(isFinishedCode([{ branch: 'develop', hasChanges: true }, clean('develop')])).toBe(false);
  });
});
