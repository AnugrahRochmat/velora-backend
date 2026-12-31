import type {
  FastifyPluginAsyncTypebox,
  FastifyPluginCallbackTypebox,
} from '@fastify/type-provider-typebox';

import { LARGEST_FILE_BYTES } from '../config.ts';
import type { ImportSession } from '../logic/import-session.ts';
import { foundFilesSchema, importFileSchema, startImportSchema } from './import-schemas.ts';

export const importRoutes: FastifyPluginAsyncTypebox<{ session: ImportSession }> = async (
  server,
  { session },
) => {
  server.post('/api/imports', { schema: startImportSchema }, (_request, reply) => {
    void reply.code(201).send({ import: session.start() });
  });

  server.post('/api/imports/:id/found', { schema: foundFilesSchema }, (request, reply) => {
    void reply.send({ import: session.found(request.params.id, request.body) });
  });

  // Its own scope, so that this route takes bytes and nothing else.
  await server.register(importFileRoute, { session });
};

const importFileRoute: FastifyPluginCallbackTypebox<{ session: ImportSession }> = (
  server,
  { session },
  registered,
) => {
  server.removeAllContentTypeParsers();
  server.addContentTypeParser(
    'application/octet-stream',
    { parseAs: 'buffer' },
    (_request, body, done) => {
      done(null, body);
    },
  );

  server.post(
    '/api/imports/:id/files',
    { schema: importFileSchema, bodyLimit: LARGEST_FILE_BYTES },
    async (request, reply) => {
      const file = {
        name: request.query.name,
        nextName: request.query.nextName,
        // An empty file may arrive without any body.
        bytes: Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0),
      };
      const view = await session.importFile(request.params.id, file, (error, fileName) => {
        request.log.warn({ err: error, fileName }, 'A file was not imported.');
      });
      return reply.send({ import: view });
    },
  );
  registered();
};
