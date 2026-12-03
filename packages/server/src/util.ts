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

/** Detail of a validation or I/O error, for a French message. */
export function errorDetail(error: unknown): string {
  if (error instanceof z.ZodError) return z.prettifyError(error);
  return error instanceof Error ? error.message : String(error);
}
