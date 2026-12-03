import { inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { readStored, writeStored } from './storage';

const SESSION_KEY = 'td.session';

/** Dock session given by `POST /api/login` when the server has a dock password. */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly router = inject(Router);
  readonly token = signal<string | null>(readStored(SESSION_KEY));

  set(token: string | null): void {
    this.token.set(token);
    writeStored(SESSION_KEY, token);
  }

  /** The session is over (refused, closed): forget it and ask for the password. */
  expire(): void {
    this.set(null);
    void this.router.navigate(['/login']);
  }
}
