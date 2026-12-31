import swagger from '@fastify/swagger';
import Fastify, { type FastifyError, type FastifyServerOptions } from 'fastify';

import { API_VERSION } from '../config.ts';
import { handleError, sendBadRequest } from './errors.ts';
import { addFrontend, opensStartPage, sendStartPage } from './frontend.ts';
import { addHealthRoute } from './health.ts';

export interface ServerOptions {
  frontendDir: string;
  logger: FastifyServerOptions['logger'];
}

export async function buildServer({ frontendDir, logger }: ServerOptions) {
  const server = Fastify({
    logger: logger ?? false,
    // Stopping must not wait for an open browser tab.
    forceCloseConnections: true,
    // A broken address never reaches the error handler.
    frameworkErrors: (error, request, reply) => {
      request.log.info(error);
      void sendBadRequest(reply, error.statusCode ?? 400);
    },
  });
  // The file plugin refuses some odd addresses (/Index.html on Windows). To the
  // user they are addresses that do not exist, so they open the start page too.
  server.setErrorHandler((error: FastifyError, request, reply) =>
    error.statusCode === 403 && opensStartPage(request, frontendDir)
      ? sendStartPage(reply)
      : handleError(error, request, reply),
  );

  // Must be registered before the routes it documents.
  await server.register(swagger, {
    openapi: { openapi: '3.1.0', info: { title: 'Velora API', version: API_VERSION } },
  });
  addHealthRoute(server);
  await addFrontend(server, frontendDir);

  return server;
}
