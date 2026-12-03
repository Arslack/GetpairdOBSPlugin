import { msg } from '@texte-distant/shared';
import type { FastifyError, FastifyInstance } from 'fastify';
import type { z } from 'zod';
import { parseOrThrow, UserError } from '../util.js';

/** HTTP error with a stable `code` and a localized `message`. */
export class ApiError extends UserError {
  override readonly name = 'ApiError';

  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const notFound = (message: string): ApiError => new ApiError(404, 'NOT_FOUND', message);

/** Body of every error answer. */
export interface ErrorBody {
  error: { code: string; message: string };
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
 * Error answers: `ApiError` as given, other `UserError`s (refused by a manager: unknown field,
 * Source in use…) as 400, Fastify errors (bad JSON…) with their status, anything else as 500
 * without details (they go to the server console, never secrets: messages only).
 */
export function registerErrorHandling(app: FastifyInstance): void {
  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send(errorBody('NOT_FOUND', msg.api.notFound)),
  );
  app.setErrorHandler((error: FastifyError | Error, _request, reply) => {
    if (error instanceof ApiError) {
      return reply.code(error.statusCode).send(errorBody(error.code, error.message));
    }
    if (error instanceof UserError) {
      const code = 'code' in error && typeof error.code === 'string' ? error.code : 'REFUSED';
      return reply.code(400).send(errorBody(code, error.message));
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

export function errorBody(code: string, message: string): ErrorBody {
  return { error: { code, message } };
}
