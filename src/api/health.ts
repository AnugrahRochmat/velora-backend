import type { FastifyInstance } from 'fastify';

const healthSchema = {
  operationId: 'getHealth',
  summary: 'Is Velora running?',
  response: {
    200: {
      description: 'Velora is running.',
      type: 'object',
      required: ['app'],
      additionalProperties: false,
      properties: { app: { type: 'string', const: 'velora' } },
    },
  },
} as const;

export function addHealthRoute(server: FastifyInstance): void {
  server.get('/api/health', { schema: healthSchema }, (_request, reply) =>
    reply.header('cache-control', 'no-store').send({ app: 'velora' }),
  );
}
