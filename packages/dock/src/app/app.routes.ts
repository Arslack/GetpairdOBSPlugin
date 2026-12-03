import type { Routes } from '@angular/router';

/** Pages of the dock (PLAN.md §15); each one is loaded when first opened. */
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'direct' },
  { path: 'direct', loadComponent: () => import('./pages/direct/direct').then((m) => m.Direct) },
  { path: 'sources', loadComponent: () => import('./pages/sources').then((m) => m.Sources) },
  { path: 'stations', loadComponent: () => import('./pages/stations').then((m) => m.Stations) },
  { path: 'profiles', loadComponent: () => import('./pages/profiles').then((m) => m.Profiles) },
  { path: 'settings', loadComponent: () => import('./pages/settings').then((m) => m.Settings) },
  { path: 'login', loadComponent: () => import('./pages/login').then((m) => m.Login) },
  { path: '**', redirectTo: 'direct' },
];
