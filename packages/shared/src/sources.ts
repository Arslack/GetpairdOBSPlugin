import * as z from 'zod';
import type { ProviderErrorInfo } from './errors.js';
import { AUTO_PROFILE } from './profiles.js';

/** Shortest polling interval accepted. */
export const MIN_POLL_INTERVAL_MS = 250;

/** Polling settings of a Source (PLAN.md §9). */
export const pollingSettingsSchema = z.object({
  /** Interval while a round is running. */
  activeIntervalMs: z.number().int().min(MIN_POLL_INTERVAL_MS).default(500),
  /** Interval otherwise (between rounds, paused round, login required…). */
  idleIntervalMs: z.number().int().min(MIN_POLL_INTERVAL_MS).default(5000),
});
export type PollingSettings = z.output<typeof pollingSettingsSchema>;

/**
 * A Source = provider + configuration (e.g. "Tournoi samedi" → getpaird + URL).
 * Secret fields (cookie…) are not part of `config`: they live in the encrypted secrets file.
 */
export const sourceSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1),
  providerId: z.string().min(1),
  enabled: z.boolean().default(true),
  config: z.record(z.string(), z.unknown()).default({}),
  polling: pollingSettingsSchema.prefault({}),
  /** Game profile: `auto` (from `tournament.game`) or a forced profile id. */
  profileId: z.string().min(1).default(AUTO_PROFILE),
});
export type Source = z.output<typeof sourceSchema>;

/**
 * - `STARTING`: no answer yet;
 * - `OK`: last fetch succeeded;
 * - `DEGRADED`: ≥ 3 consecutive failures;
 * - `DOWN`: no success for a while (10 s by default);
 * - `STOPPED`: source disabled.
 */
export type SourceStatus = 'STARTING' | 'OK' | 'DEGRADED' | 'DOWN' | 'STOPPED';

export interface SourceState {
  status: SourceStatus;
  /** The site asks for a (new) login: polling slows down until the cookie is renewed. */
  needsLogin: boolean;
  lastSuccessAt: string | null;
  lastError: (ProviderErrorInfo & { at: string }) | null;
  /** Duration of the last successful request. */
  latencyMs: number | null;
  consecutiveFailures: number;
}

/** Why a browser login did not give a cookie. */
export type BrowserLoginFailure =
  | 'NO_BROWSER'
  | 'LAUNCH_FAILED'
  | 'CLOSED'
  | 'TIMEOUT'
  | 'NOT_LOGGED_IN'
  | 'BUSY'
  | 'CANCELLED'
  /** The login worked but the cookie could not be saved. */
  | 'SAVE_FAILED';

/** Result of a browser login as told to the docks: never the cookie itself. */
export type BrowserLoginOutcome =
  { ok: true; message: string } | { ok: false; reason: BrowserLoginFailure; message: string };
