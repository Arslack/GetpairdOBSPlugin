import {
  msg,
  isLoginError,
  isRoundRunning,
  type PollingSettings,
  type SourceState,
  type SourceStatus,
  type TournamentSnapshot,
} from '@texte-distant/shared';
import { ProviderError, type ProviderInstance } from '../providers/types.js';
import { errorDetail } from '../util.js';

export interface PollerOptions extends PollingSettings {
  /** Ceiling of the delay between attempts after repeated failures. */
  maxBackoffMs: number;
  /** Delay between attempts while the site asks for a new login. */
  loginRetryMs: number;
  /** Consecutive failures before `DEGRADED`. */
  degradedAfterFailures: number;
  /** Time without success before `DOWN` (raised to twice the idle interval if needed). */
  downAfterMs: number;
}

export const DEFAULT_POLLER_OPTIONS: Omit<PollerOptions, keyof PollingSettings> = {
  maxBackoffMs: 5_000,
  loginRetryMs: 30_000,
  degradedAfterFailures: 3,
  downAfterMs: 10_000,
};

export interface PollerHooks {
  onSnapshot(snapshot: TournamentSnapshot): void;
  onState(state: SourceState): void;
  onError?(error: ProviderError): void;
}

/**
 * Polls one provider instance (PLAN.md §9): never two requests at once, fast while a round
 * is running, slow otherwise, progressive backoff on failures, `Retry-After` honoured.
 */
export class Poller {
  private state: SourceState = {
    status: 'STARTING',
    needsLogin: false,
    lastSuccessAt: null,
    lastError: null,
    latencyMs: null,
    consecutiveFailures: 0,
  };
  private controller: AbortController | null = null;
  private loop: Promise<void> | null = null;
  private wakeUp: (() => void) | null = null;
  private startedAt = 0;

  constructor(
    private readonly instance: ProviderInstance,
    private readonly options: PollerOptions,
    private readonly hooks: PollerHooks,
    private readonly now: () => Date = () => new Date(),
  ) {}

  get current(): SourceState {
    return this.state;
  }

  start(): void {
    if (this.loop !== null) return;
    this.controller = new AbortController();
    this.startedAt = this.now().getTime();
    this.setState(this.state);
    this.loop = this.run(this.controller.signal);
  }

  /** Cancels the request in progress and waits for the loop to end. */
  async stop(): Promise<void> {
    this.controller?.abort(new Error('Poller stopped'));
    this.wakeUp?.();
    await this.loop;
    this.loop = null;
    this.controller = null;
    this.setState(this.state, { stopped: true });
  }

  /** Re-evaluates the status against the clock (called every second, even while waiting). */
  refresh(): void {
    if (this.loop !== null) this.setState(this.state);
  }

  private async run(signal: AbortSignal): Promise<void> {
    while (!signal.aborted) {
      const started = this.now().getTime();
      let delay: number;
      try {
        delay = this.onSuccess(await this.instance.fetch(signal), started);
      } catch (error) {
        if (signal.aborted) break;
        delay = this.onFailure(toProviderError(error));
      }
      // The interval runs from the start of the request.
      await this.sleep(delay - (this.now().getTime() - started), signal);
    }
  }

  private onSuccess(snapshot: TournamentSnapshot, started: number): number {
    this.setState({
      ...this.state,
      needsLogin: false,
      lastSuccessAt: this.now().toISOString(),
      latencyMs: this.now().getTime() - started,
      consecutiveFailures: 0,
    });
    try {
      this.hooks.onSnapshot(snapshot);
    } catch (error) {
      // A failing listener is a bug of ours, not of the site: the Source stays OK.
      console.error(msg.provider.internal(errorDetail(error)));
    }
    return isRoundRunning(snapshot.round)
      ? this.options.activeIntervalMs
      : this.options.idleIntervalMs;
  }

  private onFailure(error: ProviderError): number {
    const failures = this.state.consecutiveFailures + 1;
    const needsLogin = isLoginError(error.code);
    this.setState({
      ...this.state,
      needsLogin,
      lastError: { ...error.toInfo(), at: this.now().toISOString() },
      consecutiveFailures: failures,
    });
    this.hooks.onError?.(error);

    if (needsLogin) return this.options.loginRetryMs;
    const backoff = Math.min(
      this.options.maxBackoffMs,
      this.options.activeIntervalMs * 2 ** failures,
    );
    return Math.max(backoff, (error.retryAfterSec ?? 0) * 1000);
  }

  /** Waits `ms`, or less if stopped. */
  private sleep(ms: number, signal: AbortSignal): Promise<void> {
    if (ms <= 0 || signal.aborted) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(done, ms);
      this.wakeUp = done;
      function done(): void {
        clearTimeout(timer);
        resolve();
      }
    });
  }

  /** The status is always derived (from the clock and the counters), except when stopped. */
  private setState(next: SourceState, { stopped = false } = {}): void {
    const state = { ...next, status: stopped ? 'STOPPED' : this.statusOf(next) };
    if (sameState(state, this.state)) return;
    this.state = state;
    this.hooks.onState(state);
  }

  private statusOf(state: SourceState): SourceStatus {
    const now = this.now().getTime();
    const downAfter = Math.max(this.options.downAfterMs, this.options.idleIntervalMs * 2);
    const lastSuccess = state.lastSuccessAt === null ? null : Date.parse(state.lastSuccessAt);
    if (now - (lastSuccess ?? this.startedAt) >= downAfter) return 'DOWN';
    if (state.consecutiveFailures >= this.options.degradedAfterFailures) return 'DEGRADED';
    return lastSuccess === null ? 'STARTING' : 'OK';
  }
}

function sameState(a: SourceState, b: SourceState): boolean {
  return (
    a.status === b.status &&
    a.needsLogin === b.needsLogin &&
    a.lastSuccessAt === b.lastSuccessAt &&
    a.latencyMs === b.latencyMs &&
    a.consecutiveFailures === b.consecutiveFailures &&
    a.lastError?.at === b.lastError?.at
  );
}

function toProviderError(error: unknown): ProviderError {
  if (error instanceof ProviderError) return error;
  return new ProviderError('INTERNAL', msg.provider.internal(errorDetail(error)), undefined, {
    cause: error,
  });
}
