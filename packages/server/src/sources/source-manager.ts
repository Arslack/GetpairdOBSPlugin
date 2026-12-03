import { EventEmitter } from 'node:events';
import {
  computeRoundTimer,
  msg,
  isLoginError,
  sourceSchema,
  type PollingSettings,
  type BrowserLoginOutcome,
  type RoundTimer,
  type Source,
  type SourceState,
  type TournamentSnapshot,
} from '@texte-distant/shared';
import type { BrowserLoginService } from '../browser/login.js';
import type { ProviderRegistry, RegisteredProvider } from '../providers/registry.js';
import {
  ProviderError,
  type ConnectionTestResult,
  type ProviderDeps,
  type ProviderInstance,
} from '../providers/types.js';
import type { ConfigStore } from '../storage/config-store.js';
import type { SecretStore, SecretValues } from '../storage/secret-store.js';
import {
  errorDetail,
  findByIdOrName,
  findByIdOrThrow,
  NOT_FOUND,
  parseOrThrow,
  slugId,
  UserError,
  withoutUndefined,
} from '../util.js';
import { DEFAULT_POLLER_OPTIONS, Poller, type PollerOptions } from './poller.js';

/** What the API shows instead of a stored secret. */
export const SECRET_MASK = '••••';

/** Source management failure; see `UserError`. */
export class SourceError extends UserError {
  override readonly name = 'SourceError';
}

export interface SourceInput {
  name: string;
  providerId: string;
  /** Full configuration, secret fields included (they are split out automatically). */
  config: Record<string, unknown>;
  enabled?: boolean;
  polling?: Partial<PollingSettings>;
  /** `auto` or a forced game profile id. */
  profileId?: string;
}

export interface SourceManagerEvents {
  sources: [sources: readonly Source[]];
  snapshot: [sourceId: string, snapshot: TournamentSnapshot];
  state: [sourceId: string, state: SourceState];
  timer: [sourceId: string, timer: RoundTimer];
  /** Never carries the cookie: it is saved before the event. */
  login: [sourceId: string, result: BrowserLoginOutcome];
}

export interface SourceManagerDeps {
  registry: ProviderRegistry;
  config: ConfigStore;
  secrets: SecretStore;
  /** Browser login; without it, only pasted cookies are possible (e.g. Docker). */
  browser?: BrowserLoginService;
  providerDeps?: Partial<ProviderDeps>;
  pollerOptions?: Partial<Omit<PollerOptions, keyof PollingSettings>>;
  now?: () => Date;
  /** Minimum delay between two saves of secrets refreshed by the site. */
  secretsSaveIntervalMs?: number;
}

interface RunningSource {
  instance: ProviderInstance;
  poller: Poller;
  snapshot: TournamentSnapshot | null;
  timer: RoundTimer | null;
  /** Refreshed secrets waiting to be saved. */
  pendingSecrets: SecretValues | null;
  lastSecretsSave: number;
}

/**
 * Owns the Sources (PLAN.md §9): persists them (secrets encrypted apart), runs one poller per
 * enabled Source, recomputes the round timers every second, saves the cookies the site
 * refreshes and renews expired ones with the browser login when possible.
 */
export class SourceManager extends EventEmitter<SourceManagerEvents> {
  private readonly running = new Map<string, RunningSource>();
  /** Enabled Sources that could not start (settings no longer valid…), shown as `DOWN`. */
  private readonly startFailures = new Map<string, SourceState>();
  private readonly now: () => Date;
  private readonly secretsSaveIntervalMs: number;
  private ticker: NodeJS.Timeout | null = null;

  constructor(private readonly deps: SourceManagerDeps) {
    super();
    this.now = deps.now ?? (() => new Date());
    this.secretsSaveIntervalMs = deps.secretsSaveIntervalMs ?? 60_000;
  }

  get sources(): readonly Source[] {
    return this.deps.config.sources;
  }

  /** Source by id or by name (case-insensitive). */
  find(idOrName: string): Source {
    const source = findByIdOrName(this.sources, idOrName);
    if (source === undefined) throw new SourceError(msg.sources.notFound(idOrName));
    return source;
  }

  /** Source by exact id, `undefined` when unknown. */
  get(sourceId: string): Source | undefined {
    return this.sources.find((s) => s.id === sourceId);
  }

  getState(sourceId: string): SourceState | undefined {
    return this.running.get(sourceId)?.poller.current ?? this.startFailures.get(sourceId);
  }

  getSnapshot(sourceId: string): TournamentSnapshot | null {
    return this.running.get(sourceId)?.snapshot ?? null;
  }

  /** Starts every enabled Source and the one-second ticker. */
  start(): void {
    for (const source of this.sources) if (source.enabled) this.startSource(source);
    this.ticker ??= setInterval(() => this.tick(), 1_000);
    this.ticker.unref();
  }

  async stop(): Promise<void> {
    if (this.ticker !== null) clearInterval(this.ticker);
    this.ticker = null;
    this.startFailures.clear();
    await Promise.all([...this.running.keys()].map((id) => this.stopSource(id)));
  }

  async create(input: SourceInput): Promise<Source> {
    const provider = this.provider(input.providerId);
    const { config, secrets } = this.split(provider, input.config);
    provider.create({ ...config, ...secrets }); // validates, throws INVALID_CONFIG
    const source = parseSource({
      id: slugId(input.name, 'source'),
      name: input.name,
      providerId: input.providerId,
      enabled: input.enabled ?? true,
      config,
      polling: input.polling ?? {},
      profileId: input.profileId,
    });
    await this.deps.secrets.set(source.id, secrets);
    await this.saveSources([...this.sources, source]);
    if (source.enabled && this.ticker !== null) this.startSource(source);
    return source;
  }

  /** Updates a Source; secret fields given in `config` replace the stored ones. */
  async update(sourceId: string, patch: Partial<SourceInput>): Promise<Source> {
    const current = this.source(sourceId);
    const provider = this.provider(patch.providerId ?? current.providerId);
    const { config, secrets } = this.split(provider, { ...current.config, ...patch.config });
    provider.create({ ...config, ...this.deps.secrets.get(sourceId), ...secrets }); // validates
    const source = parseSource({
      ...current,
      ...withoutUndefined(patch),
      id: sourceId,
      config,
      polling: { ...current.polling, ...withoutUndefined(patch.polling ?? {}) },
    });
    await this.restart(sourceId, async (pending) => {
      // Cookies refreshed by the site and not saved yet are kept, unless the patch replaces them.
      const stored = this.deps.secrets.get(sourceId);
      await this.deps.secrets.set(sourceId, { ...stored, ...pending, ...secrets });
      await this.saveSources(this.sources.map((s) => (s.id === sourceId ? source : s)));
    });
    return source;
  }

  async remove(sourceId: string): Promise<void> {
    this.source(sourceId);
    // Out of the list first (refused while a station uses it): a login ending meanwhile then
    // leaves the Source alone.
    await this.saveSources(this.sources.filter((s) => s.id !== sourceId));
    await this.deps.browser?.cancel(sourceId);
    await this.stopSource(sourceId, { saveSecrets: false });
    await this.deps.secrets.delete(sourceId);
    await this.deps.browser?.deleteProfile(sourceId);
  }

  /** Secret fields of the provider, `'••••'` when one is stored, `''` otherwise (never the value). */
  maskedSecrets(sourceId: string): Record<string, string> {
    const source = this.source(sourceId);
    const stored = this.deps.secrets.get(sourceId);
    const fields = this.deps.registry.get(source.providerId)?.secretFields ?? Object.keys(stored);
    return Object.fromEntries(fields.map((field) => [field, stored[field] ? SECRET_MASK : '']));
  }

  /** The Source can open a browser login window ("Se connecter"). */
  supportsLogin(sourceId: string): boolean {
    const source = this.source(sourceId);
    if (this.deps.browser === undefined) return false;
    try {
      return this.loginTarget(source) !== null;
    } catch {
      return false; // settings no longer valid: shown `DOWN`, to be fixed first
    }
  }

  /** One request to the site with the stored settings and secrets ("Tester"). */
  async test(sourceId: string): Promise<ConnectionTestResult> {
    const source = this.source(sourceId);
    const instance = this.provider(source.providerId).create(
      this.fullConfig(source),
      this.deps.providerDeps,
    );
    try {
      return await instance.testConnection();
    } finally {
      await instance.dispose();
    }
  }

  /** Opens the login window; on success the cookie is saved and the Source restarted. */
  login(sourceId: string): Promise<BrowserLoginOutcome> {
    return this.browserLogin(sourceId, true);
  }

  /** Forgets the browser login and the saved cookie. */
  async logout(sourceId: string): Promise<void> {
    const target = this.loginTarget(this.source(sourceId));
    await this.deps.browser?.cancel(sourceId);
    // Cookies refreshed but not saved yet are dropped with the rest of the session.
    await this.restart(sourceId, async () => {
      await this.deps.browser?.deleteProfile(sourceId);
      if (target !== null) await this.patchSecrets(sourceId, { [target.secretField]: '' });
    });
  }

  private async browserLogin(sourceId: string, interactive: boolean): Promise<BrowserLoginOutcome> {
    const source = this.source(sourceId);
    const target = this.loginTarget(source);
    const browser = this.deps.browser;
    if (target === null || browser === undefined)
      throw new SourceError(msg.sources.loginUnsupported);

    const provider = this.provider(source.providerId);
    const result = await browser.login(
      sourceId,
      target,
      async (cookie) => {
        const config = this.fullConfig(source, { [target.secretField]: cookie });
        return (await provider.create(config, this.deps.providerDeps).testConnection()).ok;
      },
      { interactive },
    );
    let outcome: BrowserLoginOutcome = result;
    if (result.ok) {
      try {
        await this.restart(sourceId, () =>
          this.patchSecrets(sourceId, { [target.secretField]: result.cookie }),
        );
        outcome = { ok: true, message: result.message };
      } catch (error) {
        // Still announced: the dock waits for the outcome of the window it opened.
        outcome = { ok: false, reason: 'SAVE_FAILED', message: errorDetail(error) };
      }
    }
    this.emit('login', sourceId, outcome);
    return outcome;
  }

  private loginTarget(source: Source) {
    return this.provider(source.providerId).browserLogin(this.fullConfig(source));
  }

  /** Configuration given to the provider: settings + stored secrets (+ overrides). */
  private fullConfig(source: Source, overrides: SecretValues = {}): Record<string, unknown> {
    return { ...source.config, ...this.deps.secrets.get(source.id), ...overrides };
  }

  private patchSecrets(sourceId: string, values: SecretValues): Promise<void> {
    return this.deps.secrets.set(sourceId, { ...this.deps.secrets.get(sourceId), ...values });
  }

  /**
   * Starts polling a Source, from `snapshot` when the site is the same as before a restart.
   * A Source that cannot start never prevents the others: it is reported `DOWN` with the reason.
   */
  private startSource(source: Source, snapshot: TournamentSnapshot | null = null): void {
    if (this.running.has(source.id)) return;
    this.startFailures.delete(source.id);
    let instance: ProviderInstance;
    try {
      const provider = this.provider(source.providerId);
      instance = provider.create(this.fullConfig(source), this.deps.providerDeps);
    } catch (error) {
      this.onStartFailure(source.id, error);
      return;
    }
    const options: PollerOptions = {
      ...DEFAULT_POLLER_OPTIONS,
      ...this.deps.pollerOptions,
      ...source.polling,
    };
    const running: RunningSource = {
      instance,
      snapshot,
      timer: null,
      pendingSecrets: null,
      lastSecretsSave: 0,
      poller: new Poller(
        instance,
        options,
        {
          onSnapshot: (snapshot) => this.onSnapshot(source.id, running, snapshot),
          onState: (state) => this.emit('state', source.id, state),
          onError: (error) => this.onError(source.id, error),
        },
        this.now,
      ),
    };
    this.running.set(source.id, running);
    running.poller.start();
  }

  private onStartFailure(sourceId: string, error: unknown): void {
    const reason =
      error instanceof ProviderError
        ? error
        : new ProviderError('INTERNAL', msg.provider.internal(errorDetail(error)), undefined, {
            cause: error,
          });
    const state: SourceState = {
      status: 'DOWN',
      needsLogin: false,
      lastSuccessAt: null,
      lastError: { ...reason.toInfo(), at: this.now().toISOString() },
      latencyMs: null,
      consecutiveFailures: 0,
    };
    this.startFailures.set(sourceId, state);
    this.emit('state', sourceId, state);
  }

  private async stopSource(sourceId: string, { saveSecrets = true } = {}): Promise<void> {
    this.startFailures.delete(sourceId);
    const running = this.running.get(sourceId);
    if (running === undefined) return;
    this.running.delete(sourceId);
    await running.poller.stop();
    await running.instance.dispose();
    if (saveSecrets) await this.saveRefreshedSecrets(sourceId, running);
    // A periodic save may still be writing: the Source is only stopped once it ended.
    await this.deps.secrets.idle();
  }

  /**
   * Stops the Source, runs `write` (given the refreshed secrets not saved yet), then starts it
   * again. Stopping first means no periodic save can overwrite what `write` stores; nothing
   * is written for a Source removed in the meantime.
   */
  private async restart(
    sourceId: string,
    write: (pending: SecretValues | null) => Promise<void>,
  ): Promise<void> {
    const running = this.running.get(sourceId);
    const before = this.get(sourceId);
    await this.stopSource(sourceId, { saveSecrets: false });
    try {
      if (this.get(sourceId) !== undefined) {
        await write(running?.pendingSecrets ?? null);
      }
    } finally {
      const source = this.get(sourceId);
      if (source?.enabled && (running !== undefined || this.ticker !== null)) {
        // Same site (login, profile…): the stations keep showing the last answer meanwhile.
        const sameSite = before !== undefined && sameSiteSettings(before, source);
        this.startSource(source, sameSite ? (running?.snapshot ?? null) : null);
      }
    }
  }

  private onSnapshot(sourceId: string, running: RunningSource, snapshot: TournamentSnapshot): void {
    running.snapshot = snapshot;
    this.emit('snapshot', sourceId, snapshot);
    this.updateTimer(sourceId, running);

    // Only secrets that were configured are kept up to date (never guest cookies).
    const known = running.pendingSecrets ?? this.deps.secrets.get(sourceId);
    const refreshed = Object.entries(running.instance.currentSecrets?.() ?? {}).filter(
      ([key, value]) => known[key] && value && known[key] !== value,
    );
    if (refreshed.length > 0) {
      running.pendingSecrets = { ...known, ...Object.fromEntries(refreshed) };
    }
  }

  private onError(sourceId: string, error: ProviderError): void {
    if (!isLoginError(error.code) || !this.deps.browser?.canRenewSilently(sourceId)) return;
    void this.browserLogin(sourceId, false).catch(() => undefined);
  }

  private tick(): void {
    const now = this.now().getTime();
    for (const [sourceId, running] of this.running) {
      running.poller.refresh();
      this.updateTimer(sourceId, running);
      const due = now - running.lastSecretsSave >= this.secretsSaveIntervalMs;
      if (running.pendingSecrets !== null && due) {
        void this.saveRefreshedSecrets(sourceId, running);
      }
    }
  }

  private updateTimer(sourceId: string, running: RunningSource): void {
    if (running.snapshot === null) return;
    const timer = computeRoundTimer(running.snapshot.round, this.now());
    if (running.timer?.text === timer.text && running.timer.paused === timer.paused) return;
    running.timer = timer;
    this.emit('timer', sourceId, timer);
  }

  private async saveRefreshedSecrets(sourceId: string, running: RunningSource): Promise<void> {
    const pending = running.pendingSecrets;
    if (pending === null) return;
    running.pendingSecrets = null;
    running.lastSecretsSave = this.now().getTime();
    try {
      await this.deps.secrets.set(sourceId, pending);
    } catch {
      // Never fatal (e.g. a file locked by an antivirus): kept for the next periodic save.
      running.pendingSecrets ??= pending;
    }
  }

  private split(
    provider: RegisteredProvider,
    input: Record<string, unknown>,
  ): { config: Record<string, unknown>; secrets: SecretValues } {
    const config: Record<string, unknown> = {};
    const secrets: SecretValues = {};
    for (const [key, value] of Object.entries(input)) {
      if (!provider.secretFields.includes(key)) config[key] = value;
      // A masked secret (sent back by the dock, see `maskedSecrets`) means "unchanged".
      else if (typeof value === 'string' && value !== SECRET_MASK) secrets[key] = value;
    }
    return { config, secrets };
  }

  private source(sourceId: string): Source {
    return findByIdOrThrow(
      this.sources,
      sourceId,
      () => new SourceError(msg.sources.notFound(sourceId), { code: NOT_FOUND }),
    );
  }

  private provider(providerId: string): RegisteredProvider {
    const provider = this.deps.registry.get(providerId);
    if (provider === undefined) throw new SourceError(msg.sources.unknownProvider(providerId));
    return provider;
  }

  private async saveSources(sources: readonly Source[]): Promise<void> {
    await this.deps.config.saveSources(sources);
    this.emit('sources', this.sources);
  }
}

/** Same provider and settings: the site answers the same thing (secrets apart). */
function sameSiteSettings(a: Source, b: Source): boolean {
  return a.providerId === b.providerId && JSON.stringify(a.config) === JSON.stringify(b.config);
}

/** A Source validated with user-facing messages (never a raw validation error). */
function parseSource(value: unknown): Source {
  return parseOrThrow(sourceSchema, value, (detail) => new SourceError(detail));
}
