import { inject } from '@angular/core';
import { Router, type CanMatchFn, type Routes } from '@angular/router';
import { Account } from './core/account';

/**
 * Pages kept for administrators; the server refuses their changes to an operator anyway.
 * Unknown account (server unreachable): the page opens, and the server decides.
 */
export const adminOnly: CanMatchFn = async () => {
  const router = inject(Router);
  const info = await inject(Account).ensure();
  return info === null || info.role === 'admin' ? true : router.parseUrl('/direct');
};

/** Pages of the dock (PLAN.md §15); each one is loaded when first opened. */
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'direct' },
  { path: 'direct', loadComponent: () => import('./pages/direct/direct').then((m) => m.Direct) },
  { path: 'sources', loadComponent: () => import('./pages/sources').then((m) => m.Sources) },
  {
    path: 'stations',
    canMatch: [adminOnly],
    loadComponent: () => import('./pages/stations').then((m) => m.Stations),
  },
  { path: 'profiles', loadComponent: () => import('./pages/profiles').then((m) => m.Profiles) },
  {
    path: 'users',
    canMatch: [adminOnly],
    loadComponent: () => import('./pages/users').then((m) => m.Users),
  },
  { path: 'settings', loadComponent: () => import('./pages/settings').then((m) => m.Settings) },
  { path: 'login', loadComponent: () => import('./pages/login').then((m) => m.Login) },
  { path: '**', redirectTo: 'direct' },
];

/** Pages of `adminOnly`, left as soon as the session loses the administrator role. */
export const ADMIN_PAGES = routes.flatMap((r) =>
  r.canMatch?.includes(adminOnly) && r.path !== undefined ? [`/${r.path}`] : [],
);
