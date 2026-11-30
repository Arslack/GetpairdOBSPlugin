import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import {
  computeRoundTimer,
  fr,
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

const LOGIN_ERRORS = new Set(['AUTH_REJECTED', 'LOGIN_REDIRECT']);

/**
 * Owns the Sources (PLAN.md §9): persists them (secrets encrypted apart), runs one poller per
 * enabled Source, recomputes the round timers every second, saves the cookies the site
 * refreshes and renews expired ones with the browser login when possible.
 */
export class SourceManager extends EventEmitter<SourceManagerEvents> {
  private readonly running = new Map<string, RunningSource>();
  private readonly now: () => Date;
  private ticker: NodeJS.Timeout | null = null;

  constructor(private readonly deps: SourceManagerDeps) {
    super();
    this.now = deps.now ?? (() => new Date());
  }

  get sources(): readonly Source[] {
    return this.deps.config.sources;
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
    const allSecrets = { ...this.deps.secrets.get(sourceId), ...secrets };
    provider.create({ ...config, ...allSecrets });
    const source = sourceSchema.parse({
      ...current,
      ...patch,
      id: sourceId,
      config,
      polling: { ...current.polling, ...patch.polling },
    });
    await this.deps.secrets.set(sourceId, allSecrets);
    await this.saveSources(this.sources.map((s) => (s.id === sourceId ? source : s)));
    await this.restart(source);
    return source;
  }

  async remove(sourceId: string): Promise<void> {
    this.source(sourceId);
    await this.stopSource(sourceId, { saveSecrets: false });
    await this.deps.secrets.delete(sourceId);
    await this.deps.browser?.deleteProfile(sourceId);
    await this.saveSources(this.sources.filter((s) => s.id !== sourceId));
  }

  /** Opens the login window; on success the cookie is saved and the Source restarted. */
  login(sourceId: string): Promise<BrowserLoginResult> {
    return this.browserLogin(sourceId, true);
  }

  /** Forgets the browser login and the saved cookie. */
  async logout(sourceId: string): Promise<void> {
    const source = this.source(sourceId);
    const target = this.loginTarget(source);
    await this.deps.browser?.deleteProfile(sourceId);
    if (target !== null) {
      await this.deps.secrets.set(sourceId, {
        ...this.deps.secrets.get(sourceId),
        [target.secretField]: '',
      });
    }
    await this.restart(source);
  }

  private async browserLogin(sourceId: string, interactive: boolean): Promise<BrowserLoginResult> {
    const source = this.source(sourceId);
    const target = this.loginTarget(source);
    const browser = this.deps.browser;
    if (target === null || browser === undefined)
      throw new SourceError(fr.sources.loginUnsupported);

    const provider = this.provider(source.providerId);
    const fullConfig = (cookie: string) => ({
      ...source.config,
      ...this.deps.secrets.get(sourceId),
      [target.secretField]: cookie,
    });
    const result = await browser.login(
      sourceId,
      target,
      async (cookie) =>
        (await provider.create(fullConfig(cookie), this.deps.providerDeps).testConnection()).ok,
      { interactive },
    );
    if (result.ok) {
      await this.deps.secrets.set(sourceId, {
        ...this.deps.secrets.get(sourceId),
        [target.secretField]: result.cookie,
      });
      await this.restart(this.source(sourceId));
    }
    this.emit('login', sourceId, result);
    return result;
  }

  private loginTarget(source: Source) {
    const provider = this.provider(source.providerId);
    return provider.browserLogin({ ...source.config, ...this.deps.secrets.get(source.id) });
  }

  private startSource(source: Source): void {
    if (this.running.has(source.id)) return;
    const provider = this.provider(source.providerId);
    const instance = provider.create(
      { ...source.config, ...this.deps.secrets.get(source.id) },
      this.deps.providerDeps,
    );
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

  private async restart(source: Source): Promise<void> {
    const wasRunning = this.running.has(source.id);
    await this.stopSource(source.id, { saveSecrets: false });
    if (source.enabled && (wasRunning || this.ticker !== null)) this.startSource(source);
  }

  private onSnapshot(sourceId: string, running: RunningSource, snapshot: TournamentSnapshot): void {
    running.snapshot = snapshot;
    this.emit('snapshot', sourceId, snapshot);
    this.updateTimer(sourceId, running);

    // Only secrets that were configured are kept up to date (never guest cookies).
    const stored = this.deps.secrets.get(sourceId);
    const refreshed = Object.entries(running.instance.currentSecrets?.() ?? {}).filter(
      ([key, value]) => stored[key] && value && stored[key] !== value,
    );
    if (refreshed.length > 0)
      running.pendingSecrets = { ...stored, ...Object.fromEntries(refreshed) };
  }

  private onError(sourceId: string, error: ProviderError): void {
    if (!LOGIN_ERRORS.has(error.code) || !this.deps.browser?.canRenewSilently(sourceId)) return;
    void this.browserLogin(sourceId, false).catch(() => undefined);
  }

  private tick(): void {
    const now = this.now().getTime();
    for (const [sourceId, running] of this.running) {
      running.poller.refresh();
      this.updateTimer(sourceId, running);
      const interval = this.deps.secretsSaveIntervalMs ?? 60_000;
      if (running.pendingSecrets !== null && now - running.lastSecretsSave >= interval) {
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
    await this.deps.secrets.set(sourceId, pending);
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
