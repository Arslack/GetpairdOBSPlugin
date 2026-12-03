import { msg } from '@texte-distant/shared';
import { ProviderError } from '../types.js';

const SET_COOKIE_ATTRIBUTE = /(^|;)\s*(expires|max-age|path|domain|samesite)\s*=/i;

/** Splits "name=value" (value may contain "="); `null` without a name. */
function splitPair(text: string): [name: string, value: string] | null {
  const eq = text.indexOf('=');
  const name = eq < 0 ? '' : text.slice(0, eq).trim();
  return name === '' ? null : [name, text.slice(eq + 1).trim()];
}

/**
 * Parses the "Cookie" request header value pasted by the user ("a=1; b=2").
 * Accepts a leading "Cookie:" and rejects a "Set-Cookie" response header.
 * An empty value means "no cookie".
 */
export function parseCookieInput(input: string): Map<string, string> {
  const value = input.replace(/^\s*cookie\s*:\s*/i, '').trim();
  if (value === '') return new Map();

  if (SET_COOKIE_ATTRIBUTE.test(value)) {
    throw new ProviderError('INVALID_CONFIG', msg.config.cookieLooksLikeSetCookie);
  }
  const cookies = new Map(
    value
      .split(';')
      .map(splitPair)
      .filter((pair) => pair !== null),
  );
  if (cookies.size === 0) {
    throw new ProviderError('INVALID_CONFIG', msg.config.cookieWithoutPair);
  }
  return cookies;
}

/**
 * Minimal cookie jar for a single host: starts from the configured cookies and keeps the
 * values the site refreshes through `Set-Cookie`.
 */
export class CookieJar {
  private cookies: Map<string, string>;

  constructor(private readonly initial: ReadonlyMap<string, string>) {
    this.cookies = new Map(initial);
  }

  /** Goes back to the configured cookies (after a rejection or a login redirect). */
  reset(): void {
    this.cookies = new Map(this.initial);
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
      const [first = '', ...attributes] = header.split(';');
      const pair = splitPair(first);
      if (pair === null) continue;
      if (isExpired(attributes, now)) this.cookies.delete(pair[0]);
      else this.cookies.set(...pair);
    }
  }
}

function isExpired(attributes: readonly string[], now: Date): boolean {
  for (const attribute of attributes) {
    const [key, value] = splitPair(attribute) ?? ['', ''];
    switch (key.toLowerCase()) {
      case 'max-age':
        // An empty or invalid Max-Age is ignored (RFC 6265 §5.2.2).
        if (/^-?\d+$/.test(value) && Number(value) <= 0) return true;
        break;
      case 'expires': {
        const time = Date.parse(value);
        if (!Number.isNaN(time) && time <= now.getTime()) return true;
        break;
      }
    }
  }
  return false;
}
