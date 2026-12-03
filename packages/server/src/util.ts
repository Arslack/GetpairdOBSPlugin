import { randomBytes } from 'node:crypto';
import { z } from 'zod';

/** Readable id from a name: `Tournoi samedi` → `tournoi-samedi-1a2b3c`. */
export function slugId(name: string, fallback: string): string {
  const slug =
    name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32) || fallback;
  return `${slug}-${randomBytes(3).toString('hex')}`;
}

/** Item whose id or name matches `key` (case-insensitive). */
export function findByIdOrName<T extends { id: string; name: string }>(
  items: readonly T[],
  key: string,
): T | undefined {
  const wanted = key.toLowerCase();
  return items.find((i) => i.id.toLowerCase() === wanted || i.name.toLowerCase() === wanted);
}

/**
 * Error meant for the user: its `message` is localized (current language) and can be shown
 * as-is. The CLI, and later the HTTP API, only need to recognise this base class.
 */
export class UserError extends Error {}

/** Detail of a validation or I/O error, for a user-facing message. */
export function errorDetail(error: unknown): string {
  if (error instanceof z.ZodError) return z.prettifyError(error);
  return error instanceof Error ? error.message : String(error);
}

/** Validated `value`, or the error built by `toError` from the readable detail. */
export function parseOrThrow<T extends z.ZodType>(
  schema: T,
  value: unknown,
  toError: (detail: string) => Error,
): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw toError(errorDetail(result.error));
  return result.data;
}

/** Item with exactly this id, or the error built by `notFound`. */
export function findByIdOrThrow<T extends { id: string }>(
  items: readonly T[],
  id: string,
  notFound: () => Error,
): T {
  const item = items.find((i) => i.id === id);
  if (item === undefined) throw notFound();
  return item;
}

export type JsonObject = Record<string, unknown>;

export function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Text of a JSON scalar (string, number, boolean); `null` for anything else. */
export function scalarText(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return null;
}
