import fastifyStatic from '@fastify/static';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { existsSync } from 'node:fs';
import path from 'node:path';

import { sendNotFound } from './errors.ts';

const START_PAGE = 'index.html';

/**
 * Serves the built frontend. It may be missing: in development Velora runs
 * without it, and picks it up once it is built.
 */
export async function addFrontend(server: FastifyInstance, frontendDir: string): Promise<void> {
  await server.register(fastifyStatic, { root: frontendDir, suppressWarning: true });

  server.setNotFoundHandler((request, reply) =>
    opensStartPage(request, frontendDir) ? sendStartPage(reply) : sendNotFound(reply),
  );
}

// AC-6: the request decides, not a file extension, so /abc.def typed into the
// browser opens the start page while a missing script or image stays missing.
export function opensStartPage(request: FastifyRequest, frontendDir: string): boolean {
  const isRead = request.method === 'GET' || request.method === 'HEAD';
  const asksForPage = (request.headers.accept ?? '').includes('text/html');
  const isApiAddress = /^\/api(?:[/?]|$)/.test(request.url);
  return isRead && asksForPage && !isApiAddress && existsSync(path.join(frontendDir, START_PAGE));
}

export function sendStartPage(reply: FastifyReply): FastifyReply {
  return reply.code(200).sendFile(START_PAGE);
}
