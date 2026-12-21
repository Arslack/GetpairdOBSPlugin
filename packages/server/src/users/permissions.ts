import type { UserRole } from '@texte-distant/shared';

/**
 * Who may call a route (PLAN.md §20, M10), declared on the route as `config.access`: anyone
 * (`public`), an operator, who runs the show from the Direct page, or only an administrator.
 */
export type RouteAccess = 'public' | 'operator' | 'admin';

/** Access of a route without `config.access`: an operator reads, an administrator changes. */
export function routeAccess(method: string, declared: RouteAccess | undefined): RouteAccess {
  return declared ?? (method === 'GET' || method === 'HEAD' ? 'operator' : 'admin');
}

/** A session with `role` (`null`: none) may call a route with `access`. */
export function mayCall(role: UserRole | null, access: RouteAccess): boolean {
  if (access === 'public') return true;
  return role === 'admin' || (role === 'operator' && access === 'operator');
}
