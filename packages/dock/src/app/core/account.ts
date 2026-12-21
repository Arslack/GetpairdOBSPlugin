import { computed, effect, inject, Injectable, signal } from '@angular/core';
import type { SessionInfo, UserView } from '@texte-distant/shared';
import { Api } from './api';
import { Live } from './live';
import { Session } from './session';

/** An administrator, or anyone while no account exists (open dock). */
export function isAdmin(info: SessionInfo | null): boolean {
  return info !== null && (!info.accounts || info.user?.role === 'admin');
}

/**
 * Account of the dock session (`GET /api/me`, PLAN.md §20 M10): its role chooses the pages
 * shown. Asked again on each connection and each new session.
 */
@Injectable({ providedIn: 'root' })
export class Account {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly answer = signal<SessionInfo | null>(null);

  /** `null` until the server answered. */
  readonly info = this.answer.asReadonly();
  readonly user = computed<UserView | null>(() => this.info()?.user ?? null);
  readonly admin = computed(() => isAdmin(this.info()));

  constructor() {
    const live = inject(Live);
    void this.refresh();
    effect(() => {
      this.session.token();
      if (live.connected()) void this.refresh();
    });
  }

  /** The account, asked only when not known yet (route guards). */
  ensure(): Promise<SessionInfo | null> {
    const known = this.info();
    return known === null ? this.refresh() : Promise.resolve(known);
  }

  refresh(): Promise<SessionInfo | null> {
    const token = this.session.token();
    return this.api.me().then(
      (info) => {
        // An answer for a session replaced meanwhile is dropped.
        if (this.session.token() === token) this.answer.set(info);
        return info;
      },
      () => this.info(),
    );
  }
}
