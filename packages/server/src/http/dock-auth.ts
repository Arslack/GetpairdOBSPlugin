import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Optional password of the dock (PLAN.md §18). Without password everything is open; with one,
 * `POST /api/login` gives a session token that the REST API (`Authorization: Bearer`) and the
 * dock WebSocket (`hello.token`) require. Sessions live in memory until the server stops.
 */
export class DockAuth {
  private readonly passwordDigest: Buffer | null;
  private readonly sessions = new Set<string>();

  constructor(password: string | null) {
    this.passwordDigest = password === null ? null : digest(password);
  }

  get required(): boolean {
    return this.passwordDigest !== null;
  }

  /** New session for the right password, `null` otherwise. */
  login(password: string): string | null {
    if (this.passwordDigest === null || !sameSecret(digest(password), this.passwordDigest)) {
      return null;
    }
    const session = randomBytes(24).toString('base64url');
    this.sessions.add(session);
    return session;
  }

  logout(session: string): void {
    this.sessions.delete(session);
  }

  /** `true` when no password is set or `session` is a valid session. */
  allows(session: string | undefined): boolean {
    return !this.required || (session !== undefined && this.sessions.has(session));
  }
}

/** Constant-time comparison of two secrets (`token` of a station, password digest…). */
export function sameSecret(a: Buffer | string, b: Buffer | string): boolean {
  const left = digest(a);
  const right = digest(b);
  return timingSafeEqual(left, right);
}

function digest(value: Buffer | string): Buffer {
  return createHash('sha256').update(value).digest();
}
