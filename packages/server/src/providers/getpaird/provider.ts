import { readFile } from 'node:fs/promises';
import { fr, httpErrorCode, type TournamentSnapshot } from '@texte-distant/shared';
import { z } from 'zod';
import {
  ProviderError,
  type ConnectionTestResult,
  type ProviderDefinition,
  type ProviderDeps,
  type ProviderInstance,
} from '../types.js';
import { CookieJar, parseCookieInput } from './cookies.js';
import { normalizeGetpaird } from './normalize.js';

export const GETPAIRD_TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 5;
const DEFAULT_RETRY_AFTER_SEC = 10;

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
          message: fr.config.missingReplayFile,
        });
      }
      return;
    }
    if (config.url === '') {
      ctx.addIssue({ code: 'custom', path: ['url'], message: fr.config.missingUrl });
    } else if (!/^https?:\/\/[^/\s]+/i.test(config.url) || !URL.canParse(config.url)) {
      ctx.addIssue({ code: 'custom', path: ['url'], message: fr.config.invalidUrl });
    }
  });

export type GetpairdConfig = z.output<typeof getpairdConfigSchema>;

export interface GetpairdOptions {
  timeoutMs?: number;
}

export const getpairdProvider: ProviderDefinition<GetpairdConfig> = {
  id: 'getpaird',
  displayName: 'getpaird',
  configSchema: getpairdConfigSchema,
  secretFields: ['cookie'],
  create: (config, deps) => new GetpairdInstance(config, deps),
};

export class GetpairdInstance implements ProviderInstance {
  private readonly deps: ProviderDeps;
  private readonly jar: CookieJar;
  private readonly timeoutMs: number;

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
    this.timeoutMs = options.timeoutMs ?? GETPAIRD_TIMEOUT_MS;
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
      throw new ProviderError('PARSE', fr.provider.parse(), undefined, { cause: error });
    }
    return normalizeGetpaird(json, this.deps.now());
  }

  async testConnection(): Promise<ConnectionTestResult> {
    try {
      const snapshot = await this.fetch(new AbortController().signal);
      return {
        ok: true,
        message: fr.provider.connectionOk(snapshot.tournament.name, snapshot.round.label),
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

  private async readReplay(): Promise<string> {
    try {
      return stripBom(await this.deps.readFile(this.config.replayFile));
    } catch (error) {
      throw new ProviderError(
        'REPLAY_FILE',
        fr.provider.replayFile(this.config.replayFile),
        undefined,
        {
          cause: error,
        },
      );
    }
  }

  private async fetchLive(signal: AbortSignal): Promise<string> {
    const timeout = AbortSignal.timeout(this.timeoutMs);
    const combined = AbortSignal.any([signal, timeout]);
    const host = new URL(this.config.url).host;
    const hasCookie = this.jar.hasConfiguredCookie;

    try {
      let url = this.config.url;
      for (let redirects = 0; ; redirects++) {
        const sameHost = new URL(url).host === host;
        const headers = new Headers({ Accept: 'application/json' });
        const cookie = sameHost ? this.jar.header() : undefined;
        if (cookie !== undefined) headers.set('Cookie', cookie);

        const response = await this.deps.fetch(url, {
          headers,
          redirect: 'manual',
          signal: combined,
        });
        if (sameHost) this.jar.update(response.headers.getSetCookie(), this.deps.now());

        const location = response.headers.get('location');
        if (response.status >= 300 && response.status < 400 && location !== null) {
          const next = new URL(location, url);
          if (isLoginPage(next)) {
            // The login page swaps our cookies for a guest session: start again from the config.
            this.jar.reset();
            throw new ProviderError('LOGIN_REDIRECT', fr.provider.loginRedirect(hasCookie));
          }
          if (redirects >= MAX_REDIRECTS) {
            throw new ProviderError('NETWORK', fr.provider.tooManyRedirects());
          }
          url = next.href;
          continue;
        }

        if (response.url !== '' && isLoginPage(new URL(response.url))) {
          this.jar.reset();
          throw new ProviderError('LOGIN_REDIRECT', fr.provider.loginRedirect(hasCookie));
        }
        if (response.status === 401 || response.status === 403) {
          this.jar.reset();
          throw new ProviderError(
            'AUTH_REJECTED',
            fr.provider.authRejected(response.status, hasCookie),
          );
        }
        if (response.status === 429) {
          const retryAfter = parseRetryAfter(response.headers.get('retry-after'), this.deps.now());
          throw new ProviderError(
            httpErrorCode(429),
            fr.provider.rateLimited(retryAfter),
            retryAfter,
          );
        }
        if (!response.ok) {
          throw new ProviderError(
            httpErrorCode(response.status),
            fr.provider.httpError(response.status),
          );
        }

        // Explicit UTF-8 decoding, whatever the announced charset.
        const text = stripBom(new TextDecoder('utf-8').decode(await response.arrayBuffer()));
        if (!/^\s*[{[]/.test(text)) {
          throw new ProviderError(
            'NOT_JSON',
            fr.provider.notJson(response.headers.get('content-type') ?? ''),
          );
        }
        return text;
      }
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      if (signal.aborted) throw signal.reason;
      if (timeout.aborted) {
        throw new ProviderError(
          'TIMEOUT',
          fr.provider.timeout(Math.round(this.timeoutMs / 1000)),
          undefined,
          {
            cause: error,
          },
        );
      }
      throw new ProviderError('NETWORK', fr.provider.network(), undefined, { cause: error });
    }
  }
}

function isLoginPage(url: URL): boolean {
  return /\/login/i.test(url.pathname);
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

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}
