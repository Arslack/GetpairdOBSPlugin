import { EventEmitter } from 'node:events';
import { randomToken, sameSecret } from '../util.js';

/**
 * Optional password of the dock (PLAN.md §18). Without password everything is open; with one,
 * `POST /api/login` gives a session token that the REST API (`Authorization: Bearer`) and the
 * dock WebSocket (`hello.token`) require. Sessions live in memory until the server stops; a
 * `logout` event lets the WebSocket close the docks of an ended session.
 */
export class DockAuth extends EventEmitter<{ logout: [session: string] }> {
  private readonly sessions = new Set<string>();

  constructor(private readonly password: string | null) {
    super();
  }

  get required(): boolean {
    return this.password !== null;
  }

  /** New session for the right password, `null` otherwise. */
  login(password: string): string | null {
    if (this.password === null || !sameSecret(password, this.password)) return null;
    const session = randomToken();
    this.sessions.add(session);
    return session;
  }

  logout(session: string): void {
    if (this.sessions.delete(session)) this.emit('logout', session);
  }

  /** `true` when no password is set or `session` is a valid session. */
  allows(session: string | undefined): boolean {
    return !this.required || (session !== undefined && this.sessions.has(session));
  }
}
