import type { UserRole } from '@texte-distant/shared';
import { isJsonObject } from '../util.js';

/**
 * Actions an operator may take (PLAN.md §20, M10): run the show from the Direct page, log a
 * Source in and test it, manage its own session. Keys are `METHOD route` with Fastify's route
 * patterns, never the raw URL.
 */
const OPERATOR_ACTIONS = new Set([
  'POST /api/logout',
  'PUT /api/me/password',
  'POST /api/sources/:id/login',
  'POST /api/sources/:id/test',
  'POST /api/stations/:id/manual',
  'POST /api/stations/:id/slots/:slotId/lock',
  'POST /api/stations/:id/slots/:slotId/unlock',
  'PATCH /api/stations/:id/fields/:fieldId',
  'PUT /api/stations/:id/fields/:fieldId/value',
  'DELETE /api/stations/:id/fields/:fieldId/value',
  'POST /api/stations/:id/fields/:fieldId/answer',
]);

/** Readable by an operator: everything but the accounts. */
const ADMIN_READ = '/api/users';

/** Slot changes an operator may make: which match a slot shows. */
const SLOT_ROUTE = '/api/stations/:id/slots/:slotId';
const OPERATOR_SLOT_KEYS = new Set(['target']);

/** `role` may call `method route` with `body`. */
export function isAllowed(role: UserRole, method: string, route: string, body: unknown): boolean {
  if (role === 'admin') return true;
  if (method === 'GET' || method === 'HEAD') return route !== ADMIN_READ;
  if (route === SLOT_ROUTE && (method === 'PUT' || method === 'POST')) {
    return isJsonObject(body) && Object.keys(body).every((key) => OPERATOR_SLOT_KEYS.has(key));
  }
  return OPERATOR_ACTIONS.has(`${method} ${route}`);
}
