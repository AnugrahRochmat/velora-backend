import type { FastifyInstance } from 'fastify';

const REFUSED = 'Velora only answers requests made to this computer.';

/**
 * Every request must name this computer. This stops another website from reaching
 * ride data by pointing its own name at 127.0.0.1.
 */
export function addHostCheck(server: FastifyInstance, port: number): void {
  // A browser leaves the port out when it is the usual one for http.
  const suffix = port === 80 ? ['', ':80'] : [`:${String(port)}`];
  const own = ['127.0.0.1', 'localhost'].flatMap((name) => suffix.map((end) => name + end));
  server.addHook('onRequest', async (request, reply) => {
    if (!own.includes((request.headers.host ?? '').toLowerCase())) {
      request.log.warn({ host: request.headers.host }, 'A request for another host was refused.');
      return reply.code(403).send({ message: REFUSED });
    }
  });
}
