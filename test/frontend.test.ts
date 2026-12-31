import { describe, expect, it } from 'vitest';

import {
  START_PAGE,
  makeTemporaryFolder,
  startTestServer,
  writeInventedFrontend,
} from './helpers.ts';

// What a browser sends when an address is opened, reloaded or reached with Back.
const BROWSER_PAGE = { accept: 'text/html,application/xhtml+xml,*/*;q=0.8' };

async function startWithFrontend() {
  const folder = makeTemporaryFolder();
  writeInventedFrontend(folder);
  return startTestServer(folder);
}

describe('page addresses (AC-6)', () => {
  it.each([
    '/',
    '/rides',
    '/rides/',
    '/settings?tab=1',
    '/does-not-exist',
    '/abc.def',
    '/a/b/c',
    '/assets',
    '/assets/',
    '/.hidden',
    '//rides',
    '/Index.html',
  ])('opens the start page for %s', async (url) => {
    const server = await startWithFrontend();

    const response = await server.inject({ url, headers: BROWSER_PAGE });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.body).toBe(START_PAGE);
  });
});

describe('frontend files', () => {
  it('serves a file that exists', async () => {
    const server = await startWithFrontend();

    const response = await server.inject('/assets/app.js');

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('javascript');
    expect(response.body).toBe('export {};');
  });

  it.each(['/assets/gone.js', '/gone.css', '/fonts/gone.woff2', '/gone.png', '/rides'])(
    'answers 404 for %s when HTML is not asked for',
    async (url) => {
      const server = await startWithFrontend();

      const response = await server.inject({ url, headers: { accept: '*/*' } });

      expect(response.statusCode).toBe(404);
      expect(response.json()).toStrictEqual({ message: 'Not found.' });
    },
  );

  it('never serves a file from outside the frontend folder', async () => {
    const server = await startWithFrontend();

    const response = await server.inject('/%2e%2e/%2e%2e/package.json');

    expect(response.body).not.toContain('velora');
    expect(response.statusCode).toBeGreaterThanOrEqual(400);
  });
});

describe('without a built frontend', () => {
  it('still answers the health request', async () => {
    const server = await startTestServer(`${makeTemporaryFolder()}/no-dist`);

    const response = await server.inject('/api/health');

    expect(response.statusCode).toBe(200);
  });

  it.each(['/', '/rides'])('answers 404 for the page %s', async (url) => {
    const server = await startTestServer(`${makeTemporaryFolder()}/no-dist`);

    const response = await server.inject({ url, headers: BROWSER_PAGE });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toStrictEqual({ message: 'Not found.' });
  });

  it('serves the frontend once it has been built, without a restart', async () => {
    const folder = `${makeTemporaryFolder()}/dist`;
    const server = await startTestServer(folder);
    writeInventedFrontend(folder);

    const response = await server.inject({ url: '/rides', headers: BROWSER_PAGE });

    expect(response.body).toBe(START_PAGE);
  });
});
