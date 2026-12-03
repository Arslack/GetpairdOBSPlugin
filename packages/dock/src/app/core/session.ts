import { Injectable, signal } from '@angular/core';
import { readStored, writeStored } from './storage';

const SESSION_KEY = 'td.session';

/** Dock session given by `POST /api/login` when the server has a dock password. */
@Injectable({ providedIn: 'root' })
export class Session {
  readonly token = signal<string | null>(readStored(SESSION_KEY));

  set(token: string | null): void {
    this.token.set(token);
    writeStored(SESSION_KEY, token);
  }
}
