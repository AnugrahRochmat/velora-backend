import { describe, expect, it } from 'vitest';

import { makeTemporaryFolder, startTestServer, writeInventedFrontend } from './helpers.ts';

async function startWithFrontend() {
  const folder = makeTemporaryFolder();
  writeInventedFrontend(folder);
  return startTestServer(folder);
}

describe('API errors', () => {
  it.each(['/api', '/api/anything-else', '/api/anything-else?x=1'])(
    'answers 404 with a plain message for %s, also when HTML is asked for',
    async (url) => {
      const server = await startWithFrontend();

      const response = await server.inject({ url, headers: { accept: 'text/html' } });

      expect(response.statusCode).toBe(404);
      expect(response.json()).toStrictEqual({ message: 'Not found.' });
    },
  );

  it('answers 404 to a method nothing listens for', async () => {
    const server = await startWithFrontend();

    const response = await server.inject({
      method: 'POST',
      url: '/rides',
      headers: { accept: 'text/html' },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toStrictEqual({ message: 'Not found.' });
  });

  it('keeps the same shape for a request it cannot read', async () => {
    const server = await startWithFrontend();

    const response = await server.inject({
      method: 'POST',
      url: '/api/health',
      headers: { 'content-type': 'application/json' },
      payload: '{not json',
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toStrictEqual({ message: 'Velora could not read this request.' });
  });

  it('keeps the same shape for a broken address', async () => {
    const server = await startWithFrontend();

    const response = await server.inject('/api/%');

    expect(response.statusCode).toBe(400);
    expect(response.json()).toStrictEqual({ message: 'Velora could not read this request.' });
  });

  it('does not show the details of an unexpected failure', async () => {
    const server = await startWithFrontend();
    server.get('/api/broken', () => {
      throw new Error('secret detail');
    });

    const response = await server.inject('/api/broken');

    expect(response.statusCode).toBe(500);
    expect(response.json()).toStrictEqual({ message: 'Something went wrong in Velora.' });
  });
});
