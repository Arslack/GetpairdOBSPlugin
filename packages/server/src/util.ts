import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import * as z from 'zod';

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
 * as-is. The CLI and the HTTP API only need to recognise this base class; `code` (stable,
 * e.g. `NOT_FOUND`) lets the API choose the status, `undefined` meaning a refused action.
 */
export class UserError extends Error {
  readonly code: string | undefined;

  constructor(message: string, options?: ErrorOptions & { code?: string }) {
    super(message, options);
    this.code = options?.code;
  }
}

/** `code` of a `UserError` for an unknown id (Source, station…): HTTP 404. */
export const NOT_FOUND = 'NOT_FOUND';

/** Random secret for a station token or a dock session. */
export function randomToken(): string {
  return randomBytes(24).toString('base64url');
}

/** SHA-256 digest of a secret (constant length, for comparisons and stored sessions). */
export function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/** Constant-time comparison of two secrets (station token, dock password…). */
export function sameSecret(a: string, b: string): boolean {
  return timingSafeEqual(sha256(a), sha256(b));
}

/** Drops `undefined` entries: a field left out of a patch never overrides the current value. */
export function withoutUndefined<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;
}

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
