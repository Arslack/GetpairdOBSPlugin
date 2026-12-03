import { readFile } from 'node:fs/promises';
import { msg, type TournamentSnapshot } from '@texte-distant/shared';
import { z } from 'zod';
import {
  ProviderError,
  type ConnectionTestResult,
  type ProviderDefinition,
  type ProviderDeps,
  type ProviderInstance,
} from '../types.js';
import { CookieJar, parseCookieInput } from './cookies.js';
import { normalizeGetpaird, SITE } from './normalize.js';

const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 5;
const DEFAULT_RETRY_AFTER_SEC = 10;
/** Explicit UTF-8 decoding, whatever the announced charset; also drops a BOM. */
const UTF8 = new TextDecoder('utf-8');

/**
 * - `live`: polls the overlay "data" URL (`https://getpaird.io/overlay/<token>/data`);
 * - `replay`: reads a saved JSON file instead (rehearsals, tests). The file is re-read on
 *   every fetch, so editing it updates the values.
 */
export const getpairdConfigSchema = z
  .object({
    mode: z.enum(['live', 'replay']).default('live'),
    url: z.string().trim().default(''),
    cookie: z.string().default(''),
    replayFile: z.string().trim().default(''),
  })
  .superRefine((config, ctx) => {
    if (config.mode === 'replay') {
      if (config.replayFile === '') {
        ctx.addIssue({
          code: 'custom',
          path: ['replayFile'],
          message: msg.config.missingReplayFile,
        });
      }
      return;
    }
    if (config.url === '') {
      ctx.addIssue({ code: 'custom', path: ['url'], message: msg.getpaird.missingUrl });
    } else if (!/^https?:\/\/[^/\s]+/i.test(config.url) || !URL.canParse(config.url)) {
      ctx.addIssue({ code: 'custom', path: ['url'], message: msg.config.invalidUrl });
    }
  });

export type GetpairdConfig = z.output<typeof getpairdConfigSchema>;

export interface GetpairdOptions {
  /** Request timeout; 15 s by default. */
  timeoutMs?: number;
}

export const getpairdProvider: ProviderDefinition<GetpairdConfig> = {
  id: 'getpaird',
  displayName: SITE,
  configSchema: getpairdConfigSchema,
  secretFields: ['cookie'],
  create: (config, deps) => new GetpairdInstance(config, deps),
  // The overlay URL answers a bare 401 JSON when logged out (no redirect): open the login page.
  browserLogin: (config) =>
    config.mode === 'live'
      ? {
          startUrl: new URL('/login', config.url).href,
          cookieUrl: config.url,
          secretField: 'cookie',
        }
      : null,
};

export class GetpairdInstance implements ProviderInstance {
  private readonly deps: ProviderDeps;
  private readonly jar: CookieJar;
  private readonly timeoutMs: number;
  /** Origin the cookies belong to; they are never sent elsewhere. */
  private readonly origin: string;

  constructor(
    private readonly config: GetpairdConfig,
    deps: Partial<ProviderDeps> = {},
    options: GetpairdOptions = {},
  ) {
    this.deps = {
      fetch: deps.fetch ?? globalThis.fetch,
      readFile: deps.readFile ?? ((path) => readFile(path, 'utf8')),
      now: deps.now ?? (() => new Date()),
    };
    this.timeoutMs = options.timeoutMs ?? TIMEOUT_MS;
    this.origin = config.mode === 'live' ? new URL(config.url).origin : '';
    // Validated here so that a bad cookie is reported before the first request.
    this.jar = new CookieJar(config.mode === 'live' ? parseCookieInput(config.cookie) : new Map());
  }

  async fetch(signal: AbortSignal): Promise<TournamentSnapshot> {
    const text =
      this.config.mode === 'replay' ? await this.readReplay() : await this.fetchLive(signal);
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (error) {
      throw new ProviderError('PARSE', msg.provider.parse(SITE), undefined, { cause: error });
    }
    return normalizeGetpaird(json, this.deps.now());
  }

  async testConnection(): Promise<ConnectionTestResult> {
    try {
      const snapshot = await this.fetch(new AbortController().signal);
      return {
        ok: true,
        message: msg.provider.connectionOk(snapshot.tournament.name, snapshot.round.label),
      };
    } catch (error) {
      if (error instanceof ProviderError) return { ok: false, message: error.message };
      throw error;
    }
  }

  dispose(): Promise<void> {
    this.jar.reset();
    return Promise.resolve();
  }

  currentSecrets(): Record<string, string> {
    return this.config.mode === 'live' ? { cookie: this.jar.header() ?? '' } : {};
  }

  private async readReplay(): Promise<string> {
    try {
      const text = await this.deps.readFile(this.config.replayFile);
      return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
    } catch (error) {
      throw new ProviderError(
        'REPLAY_FILE',
        msg.provider.replayFile(this.config.replayFile),
        undefined,
        { cause: error },
      );
    }
  }

  /** The login page swaps our cookies for a guest session: start again from the config. */
  private loginRedirectError(): ProviderError {
    this.jar.reset();
    return new ProviderError(
      'LOGIN_REDIRECT',
      msg.provider.loginRedirect(SITE, this.jar.hasConfiguredCookie),
    );
  }

  private async fetchLive(signal: AbortSignal): Promise<string> {
    // One controller per request, aborted by the caller or by the timeout.
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);
    const onAbort = () => controller.abort(signal.reason);
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });

    try {
      return await this.request(controller.signal);
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      if (signal.aborted) throw signal.reason;
      if (timedOut) {
        throw new ProviderError(
          'TIMEOUT',
          msg.provider.timeout(SITE, Math.round(this.timeoutMs / 1000)),
          undefined,
          { cause: error },
        );
      }
      throw new ProviderError('NETWORK', msg.provider.network(SITE), undefined, { cause: error });
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
    }
  }

  private async request(signal: AbortSignal): Promise<string> {
    const hasCookie = this.jar.hasConfiguredCookie;
    let url = this.config.url;
    for (let redirects = 0; ; redirects++) {
      // Same scheme, host and port: the cookie never leaves for another site nor plain HTTP.
      const sameOrigin = new URL(url).origin === this.origin;
      const headers = new Headers({ Accept: 'application/json' });
      const cookie = sameOrigin ? this.jar.header() : undefined;
      if (cookie !== undefined) headers.set('Cookie', cookie);

      const response = await this.deps.fetch(url, { headers, redirect: 'manual', signal });
      if (sameOrigin) this.jar.update(response.headers.getSetCookie(), this.deps.now());
      // Release the connection of any response whose body we will not read.
      if (!response.ok) await response.body?.cancel().catch(() => undefined);

      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location !== null) {
        const next = new URL(location, url);
        if (isLoginPage(next)) throw this.loginRedirectError();
        if (redirects >= MAX_REDIRECTS) {
          throw new ProviderError('NETWORK', msg.provider.tooManyRedirects(SITE));
        }
        url = next.href;
        continue;
      }

      if (response.url !== '' && isLoginPage(new URL(response.url))) {
        await response.body?.cancel().catch(() => undefined);
        throw this.loginRedirectError();
      }
      if (response.status === 401 || response.status === 403) {
        this.jar.reset();
        throw new ProviderError(
          'AUTH_REJECTED',
          msg.provider.authRejected(SITE, response.status, hasCookie),
        );
      }
      if (response.status === 429) {
        const retryAfter = parseRetryAfter(response.headers.get('retry-after'), this.deps.now());
        throw new ProviderError('HTTP_429', msg.provider.rateLimited(SITE, retryAfter), retryAfter);
      }
      if (!response.ok) {
        throw new ProviderError(
          `HTTP_${response.status}`,
          msg.provider.httpError(SITE, response.status),
        );
      }

      const text = UTF8.decode(await response.arrayBuffer());
      if (!/^\s*[{[]/.test(text)) {
        const contentType = response.headers.get('content-type') ?? '';
        throw new ProviderError(
          'NOT_JSON',
          msg.provider.notJson(SITE, contentType) + msg.getpaird.dataUrlHint,
        );
      }
      return text;
    }
  }
}

/** `/login` as a whole path segment (`/login`, `/fr/login/`), not `/login-help`. */
function isLoginPage(url: URL): boolean {
  return /\/login(\/|$)/i.test(url.pathname);
}

/** `Retry-After` in seconds or as an HTTP date; 10 s when absent or invalid. */
export function parseRetryAfter(value: string | null, now: Date): number {
  if (value === null || value.trim() === '') return DEFAULT_RETRY_AFTER_SEC;
  const seconds = Number(value.trim());
  if (Number.isFinite(seconds)) return seconds > 0 ? Math.ceil(seconds) : DEFAULT_RETRY_AFTER_SEC;
  const date = Date.parse(value);
  if (Number.isNaN(date)) return DEFAULT_RETRY_AFTER_SEC;
  return Math.max(1, Math.ceil((date - now.getTime()) / 1000));
}
