import type {
  FastifyPluginAsyncTypebox,
  FastifyPluginCallbackTypebox,
} from '@fastify/type-provider-typebox';

import { LARGEST_FILE_BYTES, RECONNECT_AFTER_MS } from '../config.ts';
import type { ImportSession } from '../logic/import-session.ts';
import {
  connectionSchema,
  currentImportSchema,
  fileNotSentSchema,
  foundFilesSchema,
  getImportSchema,
  importFileSchema,
  seenImportSchema,
  startImportSchema,
  stopImportSchema,
} from './import-schemas.ts';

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

  server.post(
    '/api/imports/:id/files/not-sent',
    { schema: fileNotSentSchema },
    (request, reply) => {
      const { name, reason } = request.body;
      request.log.warn({ fileName: name, reason }, 'A file was not sent.');
      void reply.send({ import: session.notSent(request.params.id, request.body) });
    },
  );

  server.post('/api/imports/:id/stop', { schema: stopImportSchema }, (request, reply) => {
    void reply.send({ import: session.stop(request.params.id) });
  });

  await server.register(resultRoutes, { session });
  await server.register(connectionRoute, { session });
  // Its own scope, so that this route takes bytes and nothing else.
  await server.register(importFileRoute, { session });
};

const resultRoutes: FastifyPluginCallbackTypebox<{ session: ImportSession }> = (
  server,
  { session },
  registered,
) => {
  server.get('/api/imports/current', { schema: currentImportSchema }, (_request, reply) => {
    void reply.send({ import: session.current() });
  });

  server.get('/api/imports/:id', { schema: getImportSchema }, (request, reply) => {
    void reply.send({ import: session.get(request.params.id) });
  });

  server.post('/api/imports/:id/seen', { schema: seenImportSchema }, (request, reply) => {
    void reply.send({ import: session.seen(request.params.id) });
  });
  registered();
};

const connectionRoute: FastifyPluginCallbackTypebox<{ session: ImportSession }> = (
  server,
  { session },
  registered,
) => {
  const options = { schema: connectionSchema, exposeHeadRoute: false };
  server.get('/api/imports/:id/connection', options, (request, reply) => {
    const disconnect = session.connect(request.params.id, () => reply.raw.end());
    if (!disconnect) {
      // 204 tells the browser not to reconnect.
      void reply.code(204).send(null);
      return;
    }
    // The answer stays open, so Fastify must not finish it.
    void reply.hijack();
    if (reply.raw.destroyed) {
      // The tab left before its connection could be watched.
      disconnect();
      return;
    }
    reply.raw.on('close', disconnect);
    reply.raw.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    reply.raw.write(`retry: ${String(RECONNECT_AFTER_MS)}\n\n`);
  });
  registered();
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
