import { buildServer } from './server.ts';

/** The API contract, as the running server describes it. */
export async function createOpenApiDocument(): Promise<unknown> {
  // The frontend files are not part of the contract, so no folder is needed.
  const server = await buildServer({ frontendDir: import.meta.dirname, logger: false });
  await server.ready();
  const document: unknown = JSON.parse(JSON.stringify(server.swagger()));
  await server.close();
  return document;
}
