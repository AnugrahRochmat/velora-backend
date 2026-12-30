import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { createOpenApiDocument } from '../src/api/openapi.ts';

describe('openapi.json', () => {
  it('matches what the server produces (run `npm run openapi` after a change)', async () => {
    const committed: unknown = JSON.parse(
      readFileSync(new URL('../openapi.json', import.meta.url), 'utf8'),
    );

    expect(committed).toStrictEqual(await createOpenApiDocument());
  });

  it('publishes getHealth with the constant app name', async () => {
    const document = await createOpenApiDocument();

    expect(document).toMatchObject({
      openapi: '3.1.0',
      paths: { '/api/health': { get: { operationId: 'getHealth' } } },
    });
    expect(JSON.stringify(document)).toContain('"enum":["velora"]');
  });
});
