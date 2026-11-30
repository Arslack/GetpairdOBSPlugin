import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { fr } from '@texte-distant/shared';
import type { BrowserLoginTarget } from '../providers/types.js';
import { findBrowser } from './find-browser.js';
import { launchBrowser, type BrowserCookie, type BrowserLauncher } from './launcher.js';

export type BrowserLoginFailure =
  'NO_BROWSER' | 'LAUNCH_FAILED' | 'CLOSED' | 'TIMEOUT' | 'NOT_LOGGED_IN' | 'BUSY';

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
  private readonly running = new Set<string>();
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

  /** Forgets the login ("Se déconnecter"). */
  async deleteProfile(sourceId: string): Promise<void> {
    await rm(this.profileDir(sourceId), { recursive: true, force: true });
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
  async login(
    sourceId: string,
    target: BrowserLoginTarget,
    validate: (cookie: string) => Promise<boolean>,
    { interactive }: { interactive: boolean },
  ): Promise<BrowserLoginResult> {
    if (this.running.has(sourceId)) return failure('BUSY', fr.browser.busy);
    if (!interactive) this.lastSilentAttempt.set(sourceId, this.deps.now());

    const executable = this.deps.findBrowser();
    if (executable === null) return failure('NO_BROWSER', fr.browser.notFound);

    this.running.add(sourceId);
    try {
      let session;
      try {
        session = await this.deps.launch({
          executable,
          profileDir: this.profileDir(sourceId),
          url: target.startUrl,
          headless: !interactive,
        });
      } catch (error) {
        return failure('LAUNCH_FAILED', fr.browser.launchFailed((error as Error).message));
      }

      const timeout = interactive
        ? this.options.interactiveTimeoutMs
        : this.options.silentTimeoutMs;
      const deadline = this.deps.now() + timeout;
      let lastTried = '';
      try {
        while (this.deps.now() < deadline) {
          if (session.exited) return failure('CLOSED', fr.browser.closed);
          const cookie = cookieHeaderFor(await session.cookies().catch(() => []), target.cookieUrl);
          // Each new set of cookies is checked once against the site.
          if (cookie !== '' && cookie !== lastTried) {
            lastTried = cookie;
            if (await validate(cookie)) {
              return { ok: true, cookie, message: fr.browser.success };
            }
          }
          await new Promise((resolve) => setTimeout(resolve, this.deps.pollMs));
        }
        return interactive
          ? failure('TIMEOUT', fr.browser.timeout)
          : failure('NOT_LOGGED_IN', fr.browser.notLoggedIn);
      } finally {
        await session.close().catch(() => undefined);
      }
    } finally {
      this.running.delete(sourceId);
    }
  }
}

function failure(reason: BrowserLoginFailure, message: string): BrowserLoginResult {
  return { ok: false, reason, message };
}
