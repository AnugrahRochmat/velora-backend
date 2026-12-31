import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { isSupportedNode, MINIMUM_NODE_MAJOR } from '../src/logic/node-version.js';

describe('Node version', () => {
  it.each(['26.0.0', '26.15.1', '27.1.0', '100.0.0'])('%s is new enough', (version) => {
    expect(isSupportedNode(version)).toBe(true);
  });

  it.each(['12.22.12', '20.19.0', '24.12.0', '25.9.0'])('%s is too old', (version) => {
    expect(isSupportedNode(version)).toBe(false);
  });

  it('has the same minimum as package.json', () => {
    const packageFile = path.resolve(import.meta.dirname, '../package.json');
    const { engines } = JSON.parse(readFileSync(packageFile, 'utf8')) as {
      engines: { node: string };
    };

    expect(engines.node).toBe(`>=${String(MINIMUM_NODE_MAJOR)}`);
  });
});
