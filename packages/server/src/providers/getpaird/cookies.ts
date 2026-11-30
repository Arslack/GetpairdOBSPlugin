import { fr } from '@texte-distant/shared';
import { ProviderError } from '../types.js';

const SET_COOKIE_ATTRIBUTE = /(^|;)\s*(expires|max-age|path|domain|samesite)\s*=/i;

/**
 * Parses the "Cookie" request header value pasted by the user ("a=1; b=2").
 * Accepts a leading "Cookie:" and rejects a "Set-Cookie" response header.
 * An empty value means "no cookie".
 */
export function parseCookieInput(input: string): Map<string, string> {
  const value = input.replace(/^\s*cookie\s*:\s*/i, '').trim();
  const cookies = new Map<string, string>();
  if (value === '') return cookies;

  if (SET_COOKIE_ATTRIBUTE.test(value)) {
    throw new ProviderError('INVALID_CONFIG', fr.config.cookieLooksLikeSetCookie);
  }
  for (const part of value.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 1) continue;
    const name = part.slice(0, eq).trim();
    if (name !== '') cookies.set(name, part.slice(eq + 1).trim());
  }
  if (cookies.size === 0) {
    throw new ProviderError('INVALID_CONFIG', fr.config.cookieWithoutPair);
  }
  return cookies;
}

/**
 * Minimal cookie jar for a single host: starts from the configured cookies and keeps the
 * values the site refreshes through `Set-Cookie`.
 */
export class CookieJar {
  private readonly cookies = new Map<string, string>();

  constructor(private readonly initial: ReadonlyMap<string, string>) {
    this.reset();
  }

  /** Goes back to the configured cookies (after a rejection or a login redirect). */
  reset(): void {
    this.cookies.clear();
    for (const [name, value] of this.initial) this.cookies.set(name, value);
  }

  get hasConfiguredCookie(): boolean {
    return this.initial.size > 0;
  }

  /** Value of the `Cookie` request header, or `undefined` when the jar is empty. */
  header(): string | undefined {
    if (this.cookies.size === 0) return undefined;
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  /** Applies the `Set-Cookie` headers of a response. */
  update(setCookieHeaders: readonly string[], now: Date = new Date()): void {
    for (const header of setCookieHeaders) {
      const [pair = '', ...attributes] = header.split(';');
      const eq = pair.indexOf('=');
      if (eq < 1) continue;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      if (isExpired(attributes, now)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }
}

function isExpired(attributes: readonly string[], now: Date): boolean {
  for (const attribute of attributes) {
    const eq = attribute.indexOf('=');
    const key = (eq < 0 ? attribute : attribute.slice(0, eq)).trim().toLowerCase();
    const value = eq < 0 ? '' : attribute.slice(eq + 1).trim();
    if (key === 'max-age' && Number(value) <= 0) return true;
    if (key === 'expires') {
      const time = Date.parse(value);
      if (!Number.isNaN(time) && time <= now.getTime()) return true;
    }
  }
  return false;
}
