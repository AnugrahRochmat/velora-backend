import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

const NOT_FOUND = 'Not found.';
const BAD_REQUEST = 'Velora could not read this request.';
const UNEXPECTED = 'Something went wrong in Velora.';

export function sendNotFound(reply: FastifyReply): FastifyReply {
  return reply.code(404).send({ message: NOT_FOUND });
}

export function sendBadRequest(reply: FastifyReply, statusCode: number): FastifyReply {
  return reply.code(statusCode).send({ message: BAD_REQUEST });
}

/** Details go to the log, never into the message. */
export function handleError(
  error: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
): FastifyReply {
  const statusCode = error.statusCode ?? 500;
  if (statusCode >= 500) {
    request.log.error(error);
    return reply.code(statusCode).send({ message: UNEXPECTED });
  }
  request.log.info(error);
  return sendBadRequest(reply, statusCode);
}
