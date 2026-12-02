import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import {
  computeRoundTimer,
  fr,
  isLoginError,
  sourceSchema,
  type PollingSettings,
  type RoundTimer,
  type Source,
  type SourceState,
  type TournamentSnapshot,
} from '@texte-distant/shared';
import type { BrowserLoginResult, BrowserLoginService } from '../browser/login.js';
import type { ProviderRegistry, RegisteredProvider } from '../providers/registry.js';
import type { ProviderDeps, ProviderError, ProviderInstance } from '../providers/types.js';
import type { ConfigStore } from '../storage/config-store.js';
import type { SecretStore, SecretValues } from '../storage/secret-store.js';
import { DEFAULT_POLLER_OPTIONS, Poller, type PollerOptions } from './poller.js';

/** Source management failure; `message` is in French. */
export class SourceError extends Error {
  override readonly name = 'SourceError';
}

export interface SourceInput {
  name: string;
  providerId: string;
  /** Full configuration, secret fields included (they are split out automatically). */
  config: Record<string, unknown>;
  enabled?: boolean;
  polling?: Partial<PollingSettings>;
}

export interface SourceManagerEvents {
  sources: [sources: readonly Source[]];
  snapshot: [sourceId: string, snapshot: TournamentSnapshot];
  state: [sourceId: string, state: SourceState];
  timer: [sourceId: string, timer: RoundTimer];
  login: [sourceId: string, result: BrowserLoginResult];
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
    const wanted = idOrName.toLowerCase();
    const source = this.sources.find(
      (s) => s.id.toLowerCase() === wanted || s.name.toLowerCase() === wanted,
    );
    if (source === undefined) throw new SourceError(fr.sources.notFound(idOrName));
    return source;
  }

  getState(sourceId: string): SourceState | undefined {
    return this.running.get(sourceId)?.poller.current;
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
    await Promise.all([...this.running.keys()].map((id) => this.stopSource(id)));
  }

  async create(input: SourceInput): Promise<Source> {
    const provider = this.provider(input.providerId);
    const { config, secrets } = this.split(provider, input.config);
    provider.create({ ...config, ...secrets }); // validates, throws INVALID_CONFIG
    const source = sourceSchema.parse({
      id: this.newId(input.name),
      name: input.name,
      providerId: input.providerId,
      enabled: input.enabled ?? true,
      config,
      polling: input.polling ?? {},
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
    const source = sourceSchema.parse({
      ...current,
      ...patch,
      id: sourceId,
      config,
      polling: { ...current.polling, ...patch.polling },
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
    // Out of the list first: a login ending meanwhile then leaves the Source alone.
    await this.saveSources(this.sources.filter((s) => s.id !== sourceId));
    await this.deps.browser?.cancel(sourceId);
    await this.stopSource(sourceId, { saveSecrets: false });
    await this.deps.secrets.delete(sourceId);
    await this.deps.browser?.deleteProfile(sourceId);
  }

  /** Opens the login window; on success the cookie is saved and the Source restarted. */
  login(sourceId: string): Promise<BrowserLoginResult> {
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

  private async browserLogin(sourceId: string, interactive: boolean): Promise<BrowserLoginResult> {
    const source = this.source(sourceId);
    const target = this.loginTarget(source);
    const browser = this.deps.browser;
    if (target === null || browser === undefined)
      throw new SourceError(fr.sources.loginUnsupported);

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
    if (result.ok) {
      await this.restart(sourceId, () =>
        this.patchSecrets(sourceId, { [target.secretField]: result.cookie }),
      );
    }
    this.emit('login', sourceId, result);
    return result;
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

  private startSource(source: Source): void {
    if (this.running.has(source.id)) return;
    const provider = this.provider(source.providerId);
    const instance = provider.create(this.fullConfig(source), this.deps.providerDeps);
    const options: PollerOptions = {
      ...DEFAULT_POLLER_OPTIONS,
      ...this.deps.pollerOptions,
      ...source.polling,
    };
    const running: RunningSource = {
      instance,
      snapshot: null,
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

  private async stopSource(sourceId: string, { saveSecrets = true } = {}): Promise<void> {
    const running = this.running.get(sourceId);
    if (running === undefined) return;
    this.running.delete(sourceId);
    await running.poller.stop();
    await running.instance.dispose();
    if (saveSecrets) await this.saveRefreshedSecrets(sourceId, running);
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
    await this.stopSource(sourceId, { saveSecrets: false });
    try {
      if (this.sources.some((s) => s.id === sourceId)) {
        await write(running?.pendingSecrets ?? null);
      }
    } finally {
      const source = this.sources.find((s) => s.id === sourceId);
      if (source?.enabled && (running !== undefined || this.ticker !== null)) {
        this.startSource(source);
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
      else if (typeof value === 'string') secrets[key] = value;
    }
    return { config, secrets };
  }

  private source(sourceId: string): Source {
    const source = this.sources.find((s) => s.id === sourceId);
    if (source === undefined) throw new SourceError(fr.sources.notFound(sourceId));
    return source;
  }

  private provider(providerId: string): RegisteredProvider {
    const provider = this.deps.registry.get(providerId);
    if (provider === undefined) throw new SourceError(fr.sources.unknownProvider(providerId));
    return provider;
  }

  private newId(name: string): string {
    const slug =
      name
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 32) || 'source';
    return `${slug}-${randomBytes(3).toString('hex')}`;
  }

  private async saveSources(sources: readonly Source[]): Promise<void> {
    await this.deps.config.saveSources(sources);
    this.emit('sources', this.sources);
  }
}
