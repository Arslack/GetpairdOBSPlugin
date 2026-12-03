import type {
  ProviderErrorCode,
  ProviderErrorInfo,
  TournamentSnapshot,
} from '@texte-distant/shared';
import type * as z from 'zod';
import { UserError } from '../util.js';

/** Error raised by a provider, with a code; see `UserError`. */
export class ProviderError extends UserError {
  override readonly name = 'ProviderError';

  constructor(
    override readonly code: ProviderErrorCode,
    message: string,
    readonly retryAfterSec?: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }

  toInfo(): ProviderErrorInfo {
    const { code, message, retryAfterSec } = this;
    return retryAfterSec === undefined ? { code, message } : { code, message, retryAfterSec };
  }
}

/** Side effects a provider needs, injectable for tests. */
export interface ProviderDeps {
  fetch: typeof globalThis.fetch;
  readFile: (path: string) => Promise<string>;
  now: () => Date;
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
}

/** A configured provider, polled by one Source (PLAN.md §8). */
export interface ProviderInstance {
  /** Fetches and normalizes the current state; throws `ProviderError`, or the abort reason if `signal` aborts. */
  fetch(signal: AbortSignal): Promise<TournamentSnapshot>;
  testConnection(): Promise<ConnectionTestResult>;
  dispose(): Promise<void>;
  /**
   * Current values of the secret fields when the site refreshes them (e.g. session cookie
   * renewed through `Set-Cookie`), so that they can be saved.
   */
  currentSecrets?(): Record<string, string>;
}

/** Where to log in with a browser, and which secret field receives the cookies. */
export interface BrowserLoginTarget {
  /** Page opened in the browser, usually the site's login page. */
  startUrl: string;
  /** URL whose cookies are collected once logged in. */
  cookieUrl: string;
  secretField: string;
}

/** A pairing site the server can read. Add one by registering it in `registry.ts`. */
export interface ProviderDefinition<C extends Record<string, unknown>> {
  id: string;
  displayName: string;
  /** Validates the configuration entered in the dock. */
  configSchema: z.ZodType<C>;
  /** Configuration keys stored in secrets.json and masked in the interface. */
  secretFields: readonly (keyof C & string)[];
  create(config: C, deps?: Partial<ProviderDeps>): ProviderInstance;
  /** Browser login support for this configuration (`null` when not applicable). */
  browserLogin?(config: C): BrowserLoginTarget | null;
}
