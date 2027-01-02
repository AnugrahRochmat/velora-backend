import swagger from '@fastify/swagger';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyServerOptions,
} from 'fastify';

import { API_VERSION } from '../config.ts';
import { createImportSession, type RideStore } from '../logic/import-session.ts';
import type { ResultStore } from '../logic/latest-import.ts';
import type { ListedRides } from '../logic/ride-list.ts';
import { handleError, sendBadRequest } from './errors.ts';
import { addFrontend, opensStartPage, sendStartPage } from './frontend.ts';
import { addHealthRoute } from './health.ts';
import { addHostCheck } from './host-check.ts';
import { importSchema } from './import-schemas.ts';
import { importRoutes } from './imports.ts';
import { rideSchema } from './ride-schemas.ts';
import { rideRoutes } from './rides.ts';
import { errorSchema } from './schema-parts.ts';

export interface ServerOptions {
  frontendDir: string;
  logger: FastifyServerOptions['logger'];
  /** The port Velora is reached at, for the Host check. */
  port: number;
  rideStore: RideStore & ListedRides;
  resultStore: ResultStore;
  /** How long an import waits for its tab's connection, from config. */
  abandonAfterMs: number;
}

export async function buildServer(options: ServerOptions) {
  const { frontendDir, logger, port } = options;
  const server = Fastify({
    logger: logger ?? false,
    // Stopping must not wait for an open browser tab.
    forceCloseConnections: true,
    // A broken address never reaches the error handler.
    frameworkErrors: (error, request, reply) => {
      request.log.info(error);
      void sendBadRequest(reply, error.statusCode ?? 400);
    },
  }).withTypeProvider<TypeBoxTypeProvider>();
  addHostCheck(server, port);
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
    // Shared schemas keep their own name in the contract.
    refResolver: { buildLocalReference: (schema) => schema['$id'] as string },
  });
  server.addSchema(importSchema);
  server.addSchema(errorSchema);
  server.addSchema(rideSchema);
  addHealthRoute(server);
  await addImports(server, options);
  await server.register(rideRoutes, { rides: options.rideStore });
  await addFrontend(server, frontendDir);

  return server;
}

async function addImports(server: FastifyInstance, options: ServerOptions): Promise<void> {
  const session = createImportSession({
    rides: options.rideStore,
    results: options.resultStore,
    abandonAfterMs: options.abandonAfterMs,
    onProblem: (error) => {
      server.log.error(error, 'The result of an import could not be saved or deleted.');
    },
  });
  // Before the connections are cut, so that stopping Velora ends no import.
  server.addHook('preClose', (done) => {
    session.close();
    done();
  });
  await server.register(importRoutes, { session });
}
