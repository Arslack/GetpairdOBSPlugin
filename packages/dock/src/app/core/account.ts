import { computed, effect, inject, Injectable, signal } from '@angular/core';
import type { SessionInfo, UserView } from '@texte-distant/shared';
import { Api } from './api';
import { Live } from './live';
import { Session } from './session';

/**
 * Rights of the dock session (PLAN.md §20 M10): its role chooses the pages shown. Asked with
 * `GET /api/me` for each new session, then kept up to date by the server (`account` message).
 */
@Injectable({ providedIn: 'root' })
export class Account {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly live = inject(Live);
  private readonly answer = signal<SessionInfo | null>(null);
  /** Request in flight, and the session it asks for. */
  private pending: { token: string | null; answer: Promise<SessionInfo | null> } | null = null;

  /** `null` until the server answered. */
  readonly info = this.answer.asReadonly();
  readonly user = computed<UserView | null>(() => this.info()?.user ?? null);
  readonly admin = computed(() => this.info()?.role === 'admin');

  constructor() {
    void this.refresh(); // at once, before the first change detection runs the effect
    effect(() => {
      this.session.token();
      void this.refresh();
    });
    effect(() => {
      const pushed = this.live.account();
      if (pushed !== null) this.answer.set(pushed);
    });
  }

  /** The account, asked only when not known yet (route guards). */
  ensure(): Promise<SessionInfo | null> {
    const known = this.info();
    return known === null ? this.refresh() : Promise.resolve(known);
  }

  /** Asks the server again; a request already asked for the same session is shared. */
  refresh(): Promise<SessionInfo | null> {
    const token = this.session.token();
    if (this.pending?.token === token) return this.pending.answer;
    const answer = this.api
      .me()
      .then(
        (info) => {
          // An answer for a session replaced meanwhile is dropped.
          if (this.session.token() === token) this.answer.set(info);
          return info;
        },
        () => this.info(),
      )
      .finally(() => {
        if (this.pending?.answer === answer) this.pending = null;
      });
    this.pending = { token, answer };
    return answer;
  }
}
