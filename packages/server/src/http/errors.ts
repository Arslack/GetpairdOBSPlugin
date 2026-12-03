import { msg } from '@texte-distant/shared';
import type { FastifyError, FastifyInstance } from 'fastify';
import type * as z from 'zod';
import { NOT_FOUND, parseOrThrow, UserError } from '../util.js';

/** Error tied to HTTP (status chosen by the route), with a stable `code`. */
export class ApiError extends UserError {
  override readonly name = 'ApiError';

  constructor(
    readonly statusCode: number,
    code: string,
    message: string,
  ) {
    super(message, { code });
  }
}

/** `value`, or a 404 with `message`. */
export function orNotFound<T>(value: T | undefined, message: string): T {
  if (value === undefined) throw new ApiError(404, NOT_FOUND, message);
  return value;
}

/** Request body checked against `schema`; a 400 with the details otherwise. */
export function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.output<T> {
  return parseOrThrow(
    schema,
    body ?? {},
    (detail) => new ApiError(400, 'INVALID_REQUEST', msg.api.invalidBody(detail)),
  );
}

/**
 * Error answers: `ApiError` with its status, other `UserError`s with their `code` (404 for
 * `NOT_FOUND`, otherwise 400 and `REFUSED` when they have none: unknown field, Source in
 * use…), Fastify errors (bad JSON…) with their status, anything else as 500
 * without details (they go to the server console, never secrets: messages only).
 */
export function registerErrorHandling(app: FastifyInstance): void {
  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send(errorBody(NOT_FOUND, msg.api.notFound)),
  );
  app.setErrorHandler((error: FastifyError | Error, _request, reply) => {
    if (error instanceof UserError) {
      const code = error.code ?? 'REFUSED';
      const status = error instanceof ApiError ? error.statusCode : code === NOT_FOUND ? 404 : 400;
      return reply.code(status).send(errorBody(code, error.message));
    }
    const status = 'statusCode' in error ? (error.statusCode ?? 500) : 500;
    if (status < 500) {
      return reply
        .code(status)
        .send(errorBody('INVALID_REQUEST', msg.api.invalidBody(error.message)));
    }
    console.error(error);
    return reply.code(500).send(errorBody('INTERNAL', msg.api.internal));
  });
}

export function errorBody(code: string, message: string) {
  return { error: { code, message } };
}
