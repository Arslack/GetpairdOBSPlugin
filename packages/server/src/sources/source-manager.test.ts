import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { RoundTimer, TournamentSnapshot } from '@texte-distant/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as z from 'zod';
import type { BrowserCookie, BrowserSession } from '../browser/launcher.js';
import { BrowserLoginService } from '../browser/login.js';
import { ProviderRegistry } from '../providers/registry.js';
import { ProviderError, type ProviderDefinition } from '../providers/types.js';
import { CONFIG_FILE, ConfigStore } from '../storage/config-store.js';
import { SecretStore } from '../storage/secret-store.js';
import { SourceError, SourceManager } from './source-manager.js';
import { FakeInstance, snapshot } from './test-helpers.js';

const fakeConfigSchema = z.object({
  url: z.string().min(1, 'URL manquante'),
  cookie: z.string().default(''),
});
type FakeConfig = z.output<typeof fakeConfigSchema>;

let dir: string;
let instances: FakeInstance[];
let steps: () => ConstructorParameters<typeof FakeInstance>[0];
let browserCookies: BrowserCookie[];
let validCookie: string;

const fakeProvider: ProviderDefinition<FakeConfig> = {
  id: 'fake',
  displayName: 'Fake',
  configSchema: fakeConfigSchema,
  secretFields: ['cookie'],
  create: (config) => {
    const instance = new FakeInstance(steps());
    instance.secrets = { cookie: config.cookie };
    instance.testConnection = () =>
      Promise.resolve({ ok: config.cookie === validCookie, message: '' });
    instances.push(instance);
    return instance;
  },
  browserLogin: (config) => ({
    startUrl: config.url,
    cookieUrl: config.url,
    secretField: 'cookie',
  }),
};

async function setup({ interactiveTimeoutMs = 100 } = {}) {
  const browser = new BrowserLoginService(
    dir,
    {
      findBrowser: () => '/usr/bin/chromium',
      pollMs: 1,
      launch: (): Promise<BrowserSession> =>
        Promise.resolve({
          exited: false,
          cookies: () => Promise.resolve(browserCookies),
          close: () => Promise.resolve(),
        }),
    },
    { interactiveTimeoutMs, silentTimeoutMs: 50 },
  );
  const secrets = await SecretStore.open(dir);
  const manager = new SourceManager({
    registry: new ProviderRegistry().register(fakeProvider),
    config: await ConfigStore.open(dir),
    secrets,
    browser,
    secretsSaveIntervalMs: 60_000,
  });
  managers.push(manager);
  return { manager, browser, secrets };
}

let managers: SourceManager[] = [];

const INPUT = {
  name: 'Tournoi samedi',
  providerId: 'fake',
  config: { url: 'https://site.test/data', cookie: 'session=1' },
};

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'texte-distant-'));
  instances = [];
  steps = () => [snapshot()];
  browserCookies = [];
  validCookie = 'session=new';
});
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(managers.map((manager) => manager.stop()));
  managers = [];
  await rm(dir, { recursive: true, force: true });
});

describe('SourceManager — Sources', () => {
  it('creates a Source with its secrets stored apart, encrypted', async () => {
    const { manager } = await setup();
    const source = await manager.create(INPUT);
    expect(source).toMatchObject({
      name: 'Tournoi samedi',
      providerId: 'fake',
      enabled: true,
      config: { url: 'https://site.test/data' },
      polling: { activeIntervalMs: 500, idleIntervalMs: 5000 },
    });
    expect(source.id).toMatch(/^tournoi-samedi-[0-9a-f]{6}$/);
    const configFile = await readFile(path.join(dir, CONFIG_FILE), 'utf8');
    expect(configFile).toContain('Tournoi samedi');
    expect(configFile).not.toContain('session=1');
    expect((await SecretStore.open(dir)).get(source.id)).toEqual({ cookie: 'session=1' });
  });

  it('validates the configuration before saving anything', async () => {
    const { manager } = await setup();
    await expect(manager.create({ ...INPUT, config: { url: '' } })).rejects.toMatchObject({
      code: 'INVALID_CONFIG',
      message: 'URL manquante',
    });
    await expect(manager.create({ ...INPUT, providerId: 'nope' })).rejects.toBeInstanceOf(
      SourceError,
    );
    expect(manager.sources).toEqual([]);
  });

  it('updates a Source (keeping secrets not given) and restarts it', async () => {
    const { manager } = await setup();
    const source = await manager.create(INPUT);
    manager.start();
    // instances: [validation at creation, running]
    await vi.waitFor(() => expect(instances).toHaveLength(2));
    await manager.update(source.id, {
      name: 'Dimanche',
      config: { url: 'https://site.test/other' },
    });
    // + [validation of the update, restarted]
    expect(instances[1]?.disposed).toBe(true);
    expect(instances).toHaveLength(4);
    expect(instances[3]?.secrets).toEqual({ cookie: 'session=1' });
    expect(manager.sources[0]).toMatchObject({
      name: 'Dimanche',
      config: { url: 'https://site.test/other' },
    });
    await manager.stop();
  });

  it('removes a Source with its secrets and browser profile', async () => {
    const { manager, browser } = await setup();
    const source = await manager.create(INPUT);
    await mkdir(browser.profileDir(source.id), { recursive: true });
    await manager.remove(source.id);
    expect(manager.sources).toEqual([]);
    expect(browser.hasProfile(source.id)).toBe(false);
    expect((await SecretStore.open(dir)).get(source.id)).toEqual({});
    await expect(manager.remove(source.id)).rejects.toThrow('Source introuvable');
  });

  it('reloads the Sources at the next start', async () => {
    await (await setup()).manager.create(INPUT);
    const { manager } = await setup();
    manager.start();
    await vi.waitFor(() =>
      expect(manager.getState(manager.sources[0]?.id ?? '')?.status).toBe('OK'),
    );
    await manager.stop();
  });
});

describe('SourceManager — restarts and broken settings', () => {
  it('starts the other Sources when one has settings that are no longer valid', async () => {
    const { manager: first } = await setup();
    const broken = await first.create(INPUT);
    const ok = await first.create({ ...INPUT, name: 'Dimanche' });
    const file = path.join(dir, CONFIG_FILE);
    await writeFile(file, (await readFile(file, 'utf8')).replace('"https://site.test/data"', '""'));
    const { manager } = await setup(); // the first Source now has an empty URL
    manager.start();
    expect(manager.getState(broken.id)).toMatchObject({
      status: 'DOWN',
      lastError: { code: 'INVALID_CONFIG' },
    });
    await vi.waitFor(() => expect(manager.getState(ok.id)?.status).toBe('OK'));
    await manager.stop();
    expect(manager.getState(broken.id)).toBeUndefined();
  });

  it('keeps the last snapshot across a restart, unless the site settings changed', async () => {
    const { manager } = await setup();
    const source = await manager.create(INPUT);
    // A single answer in all, then requests that never end: only a kept snapshot can be there.
    let answered = false;
    steps = () => [
      () => {
        if (answered) return new Promise<TournamentSnapshot>(() => undefined);
        answered = true;
        return Promise.resolve(snapshot());
      },
    ];
    manager.start();
    await vi.waitFor(() => expect(manager.getSnapshot(source.id)).not.toBeNull());
    await manager.update(source.id, { name: 'Dimanche' });
    expect(manager.getSnapshot(source.id)).not.toBeNull();
    await manager.update(source.id, { config: { url: 'https://site.test/other' } });
    expect(manager.getSnapshot(source.id)).toBeNull();
    await manager.stop();
  });
});

describe('SourceManager — polling, timer and refreshed secrets', () => {
  it('broadcasts snapshots, states and the timer every second', async () => {
    vi.useFakeTimers({
      now: new Date('2026-10-30T14:00:00Z'),
      toFake: ['setTimeout', 'setInterval', 'Date'],
    });
    steps = () => [snapshot({ timerEndsAt: '2026-10-30T14:00:03Z' })];
    const { manager } = await setup();
    const source = await manager.create(INPUT);
    const timers: RoundTimer[] = [];
    const snapshots: TournamentSnapshot[] = [];
    manager.on('timer', (_id, timer) => timers.push(timer));
    manager.on('snapshot', (_id, s) => snapshots.push(s));
    manager.start();
    await vi.advanceTimersByTimeAsync(4_000);
    expect(timers.map((t) => t.text)).toEqual(['00:03', '00:02', '00:01', '00:00']);
    expect(snapshots.length).toBeGreaterThan(4);
    expect(manager.getSnapshot(source.id)?.round.label).toBe('Round 1');
    await manager.stop();
    expect(manager.getState(source.id)).toBeUndefined();
  });

  it('saves cookies refreshed by the site, at most once a minute', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'Date'] });
    const { manager, secrets } = await setup();
    const source = await manager.create(INPUT);
    manager.start();
    await vi.advanceTimersByTimeAsync(10);
    const instance = instances.at(-1);
    if (instance === undefined) throw new Error('no instance');

    instance.secrets = { cookie: 'session=2' };
    await vi.advanceTimersByTimeAsync(1_500);
    expect(secrets.get(source.id)).toEqual({ cookie: 'session=2' });

    instance.secrets = { cookie: 'session=3' };
    await vi.advanceTimersByTimeAsync(5_000);
    expect(secrets.get(source.id)).toEqual({ cookie: 'session=2' });

    await manager.stop(); // pending value saved on stop
    expect((await SecretStore.open(dir)).get(source.id)).toEqual({ cookie: 'session=3' });
  });

  /** Running Source whose site refreshed the cookie twice: session=2 saved, session=3 pending. */
  async function withPendingCookie() {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'Date'] });
    const { manager, secrets } = await setup();
    const source = await manager.create(INPUT);
    manager.start();
    await vi.advanceTimersByTimeAsync(10);
    const instance = instances.at(-1);
    if (instance === undefined) throw new Error('no instance');
    instance.secrets = { cookie: 'session=2' };
    await vi.advanceTimersByTimeAsync(1_500);
    instance.secrets = { cookie: 'session=3' };
    await vi.advanceTimersByTimeAsync(5_000);
    expect(secrets.get(source.id)).toEqual({ cookie: 'session=2' });
    return { manager, secrets, source };
  }

  it('keeps refreshed cookies not saved yet when a Source is updated', async () => {
    const { manager, secrets, source } = await withPendingCookie();
    await manager.update(source.id, { name: 'Dimanche' });
    expect(secrets.get(source.id)).toEqual({ cookie: 'session=3' });
    expect(instances.at(-1)?.secrets).toEqual({ cookie: 'session=3' });
  });

  it('never lets a pending refreshed cookie undo a logout', async () => {
    const { manager, secrets, source } = await withPendingCookie();
    const set = secrets.set.bind(secrets);
    // The periodic save becomes due while the logout writes its empty cookie.
    vi.spyOn(secrets, 'set').mockImplementation(async (id, values) => {
      const write = set(id, values);
      if (values['cookie'] === '') await vi.advanceTimersByTimeAsync(61_000);
      await write;
    });
    await manager.logout(source.id);
    await vi.advanceTimersByTimeAsync(61_000);
    expect(secrets.get(source.id)).toEqual({ cookie: '' });
  });

  it('survives a failed save of refreshed cookies and retries later', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'Date'] });
    const { manager, secrets } = await setup();
    const source = await manager.create(INPUT);
    manager.start();
    await vi.advanceTimersByTimeAsync(10);
    const set = vi.spyOn(secrets, 'set').mockRejectedValueOnce(new Error('EBUSY'));
    const instance = instances.at(-1);
    if (instance) instance.secrets = { cookie: 'session=2' };
    await vi.advanceTimersByTimeAsync(1_500);
    expect(set).toHaveBeenCalledTimes(1);
    expect(secrets.get(source.id)).toEqual({ cookie: 'session=1' });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(secrets.get(source.id)).toEqual({ cookie: 'session=2' });
  });

  it('never saves cookies of a Source configured without cookie', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'Date'] });
    const { manager } = await setup();
    const source = await manager.create({ ...INPUT, config: { url: 'https://site.test/data' } });
    manager.start();
    await vi.advanceTimersByTimeAsync(10);
    const instance = instances.at(-1);
    if (instance) instance.secrets = { cookie: 'guest=1' };
    await vi.advanceTimersByTimeAsync(2_000);
    await manager.stop();
    expect((await SecretStore.open(dir)).get(source.id)).toEqual({});
  });
});

describe('SourceManager — browser login', () => {
  const cookie = (value: string): BrowserCookie[] => [
    { name: 'session', value, domain: 'site.test' },
  ];

  it('saves the cookie of a successful login and restarts the Source with it', async () => {
    const { manager } = await setup();
    const source = await manager.create(INPUT);
    manager.start();
    browserCookies = cookie('new');
    const result = await manager.login(source.id);
    expect(result).toEqual({ ok: true, message: expect.any(String) as string }); // no cookie
    expect((await SecretStore.open(dir)).get(source.id)).toEqual({ cookie: 'session=new' });
    expect(instances.at(-1)?.secrets).toEqual({ cookie: 'session=new' });
    await manager.stop();
  });

  it('keeps the old cookie when the login fails', async () => {
    const { manager } = await setup();
    const source = await manager.create(INPUT);
    browserCookies = cookie('wrong');
    expect(await manager.login(source.id)).toMatchObject({ ok: false, reason: 'TIMEOUT' });
    expect((await SecretStore.open(dir)).get(source.id)).toEqual({ cookie: 'session=1' });
  });

  it('renews an expired cookie silently with the saved browser profile', async () => {
    steps = () =>
      instances.length <= 1 ? [new ProviderError('LOGIN_REDIRECT', 'connexion')] : [snapshot()];
    const { manager, browser } = await setup();
    const source = await manager.create(INPUT);
    await mkdir(browser.profileDir(source.id), { recursive: true });
    browserCookies = cookie('new');
    const logins: boolean[] = [];
    manager.on('login', (_id, result) => logins.push(result.ok));
    manager.start();
    await vi.waitFor(() => expect(logins).toEqual([true]));
    await vi.waitFor(() => expect(manager.getState(source.id)?.status).toBe('OK'));
    expect((await SecretStore.open(dir)).get(source.id)).toEqual({ cookie: 'session=new' });
    await manager.stop();
  });

  it('does not try a silent renewal without a browser profile', async () => {
    steps = () => [new ProviderError('AUTH_REJECTED', 'refus')];
    const { manager } = await setup();
    const source = await manager.create(INPUT);
    const logins: unknown[] = [];
    manager.on('login', (_id, result) => logins.push(result));
    manager.start();
    await vi.waitFor(() => expect(manager.getState(source.id)?.needsLogin).toBe(true));
    expect(logins).toEqual([]);
    await manager.stop();
  });

  it('cancels the login of a removed Source and keeps none of its secrets', async () => {
    const { manager, browser, secrets } = await setup({ interactiveTimeoutMs: 10_000 });
    const source = await manager.create(INPUT);
    await mkdir(browser.profileDir(source.id), { recursive: true });
    browserCookies = cookie('wrong');
    const login = manager.login(source.id);
    await manager.remove(source.id);
    expect(await login).toMatchObject({ ok: false, reason: 'CANCELLED' });
    expect(secrets.get(source.id)).toEqual({});
    expect(browser.hasProfile(source.id)).toBe(false);
  });

  it('forgets the login and the cookie on logout', async () => {
    const { manager, browser } = await setup();
    const source = await manager.create(INPUT);
    await mkdir(browser.profileDir(source.id), { recursive: true });
    await manager.logout(source.id);
    expect(browser.hasProfile(source.id)).toBe(false);
    expect((await SecretStore.open(dir)).get(source.id)).toEqual({ cookie: '' });
  });
});
