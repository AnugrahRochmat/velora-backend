import { describe, expect, it } from 'vitest';

import { makeTemporaryFolder, startTestServer } from './helpers.ts';

describe('GET /api/health', () => {
  it('says Velora is running, and is not cached', async () => {
    const server = await startTestServer(makeTemporaryFolder());

    const response = await server.inject('/api/health');

    expect(response.statusCode).toBe(200);
    expect(response.json()).toStrictEqual({ app: 'velora' });
    expect(response.headers['cache-control']).toBe('no-store');
  });
});
