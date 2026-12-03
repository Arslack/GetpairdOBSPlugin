import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { msg } from '@texte-distant/shared';
import type { BrowserLoginTarget } from '../providers/types.js';
import { errorDetail } from '../util.js';
import { findBrowser } from './find-browser.js';
import { launchBrowser, type BrowserCookie, type BrowserLauncher } from './launcher.js';

export type BrowserLoginFailure =
  'NO_BROWSER' | 'LAUNCH_FAILED' | 'CLOSED' | 'TIMEOUT' | 'NOT_LOGGED_IN' | 'BUSY' | 'CANCELLED';

export type BrowserLoginResult =
  | { ok: true; cookie: string; message: string }
  | { ok: false; reason: BrowserLoginFailure; message: string };

export interface BrowserLoginDeps {
  launch: BrowserLauncher;
  findBrowser: () => string | null;
  now: () => number;
  /** Delay between two cookie checks. */
  pollMs: number;
}

export interface BrowserLoginOptions {
  /** Time left to the user to log in. */
  interactiveTimeoutMs: number;
  /** Time given to a hidden browser to restore the session. */
  silentTimeoutMs: number;
  /** Minimum delay between two silent renewals of the same Source. */
  silentMinIntervalMs: number;
}

const DEFAULT_OPTIONS: BrowserLoginOptions = {
  interactiveTimeoutMs: 5 * 60_000,
  silentTimeoutMs: 30_000,
  silentMinIntervalMs: 10 * 60_000,
};

/** `Cookie` header value for `url` built from the browser cookies (`''` when none). */
export function cookieHeaderFor(cookies: readonly BrowserCookie[], url: string): string {
  const host = new URL(url).hostname;
  return cookies
    .filter((cookie) => {
      const domain = cookie.domain.replace(/^\./, '');
      return host === domain || host.endsWith(`.${domain}`);
    })
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join('; ');
}

/**
 * Logs in to a pairing site with a real browser window (PLAN.md, "Connexion navigateur"):
 * each Source has its own browser profile, so a later hidden ("silent") run can renew an
 * expired cookie as long as the site still remembers the login.
 */
export class BrowserLoginService {
  /** Logins in progress, by Source id. */
  private readonly running = new Map<
    string,
    { abort: AbortController; done: Promise<BrowserLoginResult> }
  >();
  private readonly lastSilentAttempt = new Map<string, number>();
  private readonly deps: BrowserLoginDeps;
  private readonly options: BrowserLoginOptions;

  constructor(
    private readonly dataDir: string,
    deps: Partial<BrowserLoginDeps> = {},
    options: Partial<BrowserLoginOptions> = {},
  ) {
    this.deps = {
      launch: deps.launch ?? launchBrowser,
      findBrowser: deps.findBrowser ?? (() => findBrowser()),
      now: deps.now ?? Date.now,
      pollMs: deps.pollMs ?? 1_000,
    };
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  profileDir(sourceId: string): string {
    return path.join(this.dataDir, 'browser-profiles', sourceId);
  }

  hasProfile(sourceId: string): boolean {
    return existsSync(this.profileDir(sourceId));
  }

  /** Forgets the login ("Se déconnecter"). Call `cancel` first: a running browser locks it. */
  async deleteProfile(sourceId: string): Promise<void> {
    // Retries cover the files a just-closed browser releases late on Windows.
    await rm(this.profileDir(sourceId), {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 200,
    });
  }

  /** Stops the login in progress for this Source, if any, and waits until its window closed. */
  async cancel(sourceId: string): Promise<void> {
    const run = this.running.get(sourceId);
    if (run === undefined) return;
    run.abort.abort();
    await run.done;
  }

  /** `true` when a silent renewal may be attempted now (profile present, not too recent). */
  canRenewSilently(sourceId: string): boolean {
    const last = this.lastSilentAttempt.get(sourceId);
    return (
      this.hasProfile(sourceId) &&
      !this.running.has(sourceId) &&
      (last === undefined || this.deps.now() - last >= this.options.silentMinIntervalMs)
    );
  }

  /**
   * Opens the browser on `target.startUrl` and waits until its cookies pass `validate`.
   * `interactive: false` runs a hidden browser that only reuses the saved session.
   */
  login(
    sourceId: string,
    target: BrowserLoginTarget,
    validate: (cookie: string) => Promise<boolean>,
    { interactive }: { interactive: boolean },
  ): Promise<BrowserLoginResult> {
    if (this.running.has(sourceId)) return Promise.resolve(failure('BUSY', msg.browser.busy));
    if (!interactive) this.lastSilentAttempt.set(sourceId, this.deps.now());

    const abort = new AbortController();
    const done = this.run(sourceId, target, validate, interactive, abort.signal).finally(() =>
      this.running.delete(sourceId),
    );
    this.running.set(sourceId, { abort, done });
    return done;
  }

  private async run(
    sourceId: string,
    target: BrowserLoginTarget,
    validate: (cookie: string) => Promise<boolean>,
    interactive: boolean,
    signal: AbortSignal,
  ): Promise<BrowserLoginResult> {
    const executable = this.deps.findBrowser();
    if (executable === null) return failure('NO_BROWSER', msg.browser.notFound);

    let session;
    try {
      session = await this.deps.launch({
        executable,
        profileDir: this.profileDir(sourceId),
        url: target.startUrl,
        headless: !interactive,
      });
    } catch (error) {
      return failure('LAUNCH_FAILED', msg.browser.launchFailed(errorDetail(error)));
    }

    const timeout = interactive ? this.options.interactiveTimeoutMs : this.options.silentTimeoutMs;
    const deadline = this.deps.now() + timeout;
    let lastTried = '';
    try {
      while (this.deps.now() < deadline) {
        if (signal.aborted) return failure('CANCELLED', msg.browser.cancelled);
        if (session.exited) return failure('CLOSED', msg.browser.closed);
        const cookie = cookieHeaderFor(await session.cookies().catch(() => []), target.cookieUrl);
        // Each new set of cookies is checked once against the site; a set the provider
        // rejects outright (malformed cookie) only means "not logged in yet".
        if (cookie !== '' && cookie !== lastTried) {
          lastTried = cookie;
          if (await validate(cookie).catch(() => false)) {
            return { ok: true, cookie, message: msg.browser.success };
          }
        }
        await sleep(this.deps.pollMs, undefined, { signal }).catch(() => undefined);
      }
      return interactive
        ? failure('TIMEOUT', msg.browser.timeout)
        : failure('NOT_LOGGED_IN', msg.browser.notLoggedIn);
    } finally {
      await session.close().catch(() => undefined);
    }
  }
}

function failure(reason: BrowserLoginFailure, message: string): BrowserLoginResult {
  return { ok: false, reason, message };
}
