import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CdpConnection, type CdpSocket } from './cdp.js';
import { findBrowser } from './find-browser.js';
import type { BrowserCookie, BrowserSession, LaunchOptions } from './launcher.js';
import { BrowserLoginService, cookieHeaderFor } from './login.js';

const TARGET = {
  startUrl: 'https://getpaird.io/overlay/t/data',
  cookieUrl: 'https://getpaird.io/overlay/t/data',
  secretField: 'cookie',
};

describe('findBrowser', () => {
  const env = {
    'ProgramFiles(x86)': 'C:\\PF86',
    ProgramFiles: 'C:\\PF',
    LOCALAPPDATA: 'C:\\LA',
    PATH: '/usr/local/bin:/usr/bin',
  };

  it('prefers Chrome on Windows, with Edge as a fallback', () => {
    const edge = 'C:\\PF86\\Microsoft\\Edge\\Application\\msedge.exe';
    const chrome = 'C:\\LA\\Google\\Chrome\\Application\\chrome.exe';
    expect(findBrowser(env, 'win32', (f) => f === edge || f === chrome)).toBe(chrome);
    expect(findBrowser(env, 'win32', (f) => f === edge)).toBe(edge);
  });

  it('searches Chrome / Chromium in the PATH on Linux', () => {
    expect(findBrowser(env, 'linux', (f) => f === '/usr/bin/chromium')).toBe('/usr/bin/chromium');
  });

  it('uses TEXTE_DISTANT_BROWSER when set, and returns null when nothing exists', () => {
    expect(findBrowser({ TEXTE_DISTANT_BROWSER: '/opt/b' }, 'linux', () => true)).toBe('/opt/b');
    expect(findBrowser({ TEXTE_DISTANT_BROWSER: '/opt/b' }, 'linux', () => false)).toBeNull();
    expect(findBrowser(env, 'win32', () => false)).toBeNull();
  });
});

describe('cookieHeaderFor', () => {
  it('keeps the cookies of the host and its parent domains only', () => {
    const cookies: BrowserCookie[] = [
      { name: 'getpaird_session', value: 's', domain: 'getpaird.io' },
      { name: 'XSRF-TOKEN', value: 'x', domain: '.getpaird.io' },
      { name: 'other', value: 'o', domain: 'google.com' },
      { name: 'evil', value: 'e', domain: 'notgetpaird.io' },
    ];
    expect(cookieHeaderFor(cookies, TARGET.cookieUrl)).toBe('getpaird_session=s; XSRF-TOKEN=x');
  });
});

describe('CdpConnection', () => {
  class FakeSocket implements CdpSocket {
    sent: { id: number; method: string }[] = [];
    private message: (data: unknown) => void = () => undefined;
    private closed: () => void = () => undefined;
    send(data: string) {
      this.sent.push(JSON.parse(data) as { id: number; method: string });
    }
    close() {
      this.closed();
    }
    onMessage(listener: (data: unknown) => void) {
      this.message = listener;
    }
    onClose(listener: () => void) {
      this.closed = listener;
    }
    reply(payload: unknown) {
      this.message(JSON.stringify(payload));
    }
  }

  it('matches responses to requests and ignores events', async () => {
    const socket = new FakeSocket();
    const cdp = new CdpConnection(socket);
    const a = cdp.send<{ v: number }>('A');
    const b = cdp.send('B');
    socket.reply({ method: 'Some.event', params: {} });
    socket.reply({ id: 2, error: { message: 'nope' } });
    socket.reply({ id: 1, result: { v: 42 } });
    await expect(a).resolves.toEqual({ v: 42 });
    await expect(b).rejects.toThrow('nope');
    expect(socket.sent.map((m) => m.method)).toEqual(['A', 'B']);
  });

  it('rejects pending and new requests once closed', async () => {
    const socket = new FakeSocket();
    const cdp = new CdpConnection(socket);
    const pending = cdp.send('A');
    socket.close();
    await expect(pending).rejects.toThrow(/closed/);
    await expect(cdp.send('B')).rejects.toThrow(/closed/);
  });

  it('gives up on a request the browser never answers', async () => {
    const socket = new FakeSocket();
    const cdp = new CdpConnection(socket, { timeoutMs: 10 });
    await expect(cdp.send('Storage.getCookies')).rejects.toThrow(/timed out/);
    socket.reply({ id: 1, result: {} }); // late answer: ignored
  });
});

describe('BrowserLoginService', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'texte-distant-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  /** Fake browser whose cookies evolve at each check. */
  function fakeBrowser(cookieSteps: BrowserCookie[][], { exitAfter = Infinity } = {}) {
    const launches: LaunchOptions[] = [];
    let closed = 0;
    const launch = (options: LaunchOptions): Promise<BrowserSession> => {
      launches.push(options);
      let checks = 0;
      return Promise.resolve({
        get exited() {
          return checks >= exitAfter;
        },
        cookies: () =>
          Promise.resolve(cookieSteps[Math.min(checks++, cookieSteps.length - 1)] ?? []),
        close: () => {
          closed++;
          return Promise.resolve();
        },
      });
    };
    return { launch, launches, closed: () => closed };
  }

  function service(browser: ReturnType<typeof fakeBrowser>, now = () => Date.now()) {
    return new BrowserLoginService(
      dir,
      { launch: browser.launch, findBrowser: () => '/usr/bin/chromium', now, pollMs: 1 },
      { interactiveTimeoutMs: 200, silentTimeoutMs: 50, silentMinIntervalMs: 60_000 },
    );
  }

  const session = (value: string): BrowserCookie[] => [
    { name: 'getpaird_session', value, domain: 'getpaird.io' },
  ];

  it('waits for valid cookies, then closes the window', async () => {
    const browser = fakeBrowser([[], session('guest'), session('logged')]);
    const tried: string[] = [];
    const result = await service(browser).login(
      's1',
      TARGET,
      (cookie) => {
        tried.push(cookie);
        return Promise.resolve(cookie.endsWith('logged'));
      },
      { interactive: true },
    );
    expect(result).toMatchObject({ ok: true, cookie: 'getpaird_session=logged' });
    expect(tried).toEqual(['getpaird_session=guest', 'getpaird_session=logged']);
    expect(browser.launches[0]).toMatchObject({
      url: TARGET.startUrl,
      headless: false,
      profileDir: path.join(dir, 'browser-profiles', 's1'),
    });
    expect(browser.closed()).toBe(1);
  });

  it('keeps waiting when the site rejects a set of cookies outright', async () => {
    const browser = fakeBrowser([session('bad'), session('logged')]);
    const result = await service(browser).login(
      's1',
      TARGET,
      (cookie) =>
        cookie.endsWith('bad') ? Promise.reject(new Error('malformed')) : Promise.resolve(true),
      { interactive: true },
    );
    expect(result).toMatchObject({ ok: true, cookie: 'getpaird_session=logged' });
  });

  it('cancels a login in progress and closes its window', async () => {
    const browser = fakeBrowser([session('guest')]);
    const login = service(browser);
    const pending = login.login('s1', TARGET, () => Promise.resolve(false), {
      interactive: true,
    });
    await login.cancel('s1');
    expect(await pending).toMatchObject({ ok: false, reason: 'CANCELLED' });
    expect(browser.closed()).toBe(1);
    await login.cancel('s1'); // nothing left to cancel
  });

  it('reports a window closed by the user', async () => {
    const browser = fakeBrowser([[]], { exitAfter: 2 });
    const result = await service(browser).login('s1', TARGET, () => Promise.resolve(false), {
      interactive: true,
    });
    expect(result).toMatchObject({ ok: false, reason: 'CLOSED' });
  });

  it('gives up after the timeout', async () => {
    const browser = fakeBrowser([session('guest')]);
    const result = await service(browser).login('s1', TARGET, () => Promise.resolve(false), {
      interactive: true,
    });
    expect(result).toMatchObject({ ok: false, reason: 'TIMEOUT' });
  });

  it('runs hidden for a silent renewal and reports an expired session', async () => {
    const browser = fakeBrowser([session('guest')]);
    const result = await service(browser).login('s1', TARGET, () => Promise.resolve(false), {
      interactive: false,
    });
    expect(browser.launches[0]?.headless).toBe(true);
    expect(result).toMatchObject({ ok: false, reason: 'NOT_LOGGED_IN' });
  });

  it('reports a missing browser', async () => {
    const login = new BrowserLoginService(dir, { findBrowser: () => null });
    const result = await login.login('s1', TARGET, () => Promise.resolve(true), {
      interactive: true,
    });
    expect(result).toMatchObject({ ok: false, reason: 'NO_BROWSER' });
  });

  it('refuses two logins at once for the same Source', async () => {
    const browser = fakeBrowser([session('guest')]);
    const login = service(browser);
    const first = login.login('s1', TARGET, () => Promise.resolve(false), { interactive: true });
    const second = await login.login('s1', TARGET, () => Promise.resolve(true), {
      interactive: true,
    });
    expect(second).toMatchObject({ ok: false, reason: 'BUSY' });
    await first;
  });

  it('allows a silent renewal only with a profile, at most every 10 minutes', async () => {
    let now = 0;
    const login = service(fakeBrowser([session('x')]), () => now);
    expect(login.canRenewSilently('s1')).toBe(false); // no profile yet

    await mkdir(login.profileDir('s1'), { recursive: true });
    expect(login.canRenewSilently('s1')).toBe(true);
    await login.login('s1', TARGET, () => Promise.resolve(true), { interactive: false });
    expect(login.canRenewSilently('s1')).toBe(false);
    now = 60_000;
    expect(login.canRenewSilently('s1')).toBe(true);

    await login.deleteProfile('s1');
    expect(login.hasProfile('s1')).toBe(false);
  });
});
