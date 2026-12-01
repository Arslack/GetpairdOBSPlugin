import { spawn } from 'node:child_process';
import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { CdpConnection } from './cdp.js';

export interface BrowserCookie {
  name: string;
  value: string;
  domain: string;
}

/** A running browser controlled through the DevTools protocol. */
export interface BrowserSession {
  /** `true` once the user closed the window (or the browser died). */
  readonly exited: boolean;
  /** Every cookie of the browser profile. */
  cookies(): Promise<BrowserCookie[]>;
  close(): Promise<void>;
}

export interface LaunchOptions {
  executable: string;
  /** Dedicated profile: keeps the login between runs, never the user's own profile. */
  profileDir: string;
  url: string;
  headless: boolean;
}

export type BrowserLauncher = (options: LaunchOptions) => Promise<BrowserSession>;

const PORT_FILE = 'DevToolsActivePort';
const START_TIMEOUT_MS = 15_000;

/** Starts Edge / Chrome with remote debugging on a random local port. */
export const launchBrowser: BrowserLauncher = async (options) => {
  await mkdir(options.profileDir, { recursive: true });
  const portFile = path.join(options.profileDir, PORT_FILE);
  await rm(portFile, { force: true });

  const child = spawn(
    options.executable,
    [
      `--user-data-dir=${options.profileDir}`,
      '--remote-debugging-port=0',
      '--no-first-run',
      '--no-default-browser-check',
      ...(options.headless ? ['--headless=new'] : ['--new-window']),
      options.url,
    ],
    { stdio: 'ignore' },
  );
  let exited = false;
  const exit = new Promise<void>((resolve) => {
    child.once('exit', () => {
      exited = true;
      resolve();
    });
  });
  const spawnError = new Promise<never>((_resolve, reject) => child.once('error', reject));

  try {
    const endpoint = await Promise.race([waitForEndpoint(portFile, () => exited), spawnError]);
    const cdp = await CdpConnection.connect(endpoint);
    return {
      get exited() {
        return exited;
      },
      async cookies() {
        const result = await cdp.send<{ cookies: BrowserCookie[] }>('Storage.getCookies');
        return result.cookies;
      },
      async close() {
        // Armed first: a browser that ignores Browser.close is killed all the same.
        const killed = setTimeout(() => child.kill(), 3_000);
        if (!exited) await cdp.send('Browser.close').catch(() => undefined);
        cdp.close();
        await exit;
        clearTimeout(killed);
      },
    };
  } catch (error) {
    if (!exited) child.kill();
    throw error;
  }
};

/** The browser writes "<port>\n<browser target path>" once its DevTools server listens. */
async function waitForEndpoint(portFile: string, hasExited: () => boolean): Promise<string> {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (hasExited()) throw new Error('the browser closed right away');
    const content = await readFile(portFile, 'utf8').catch(() => '');
    const [port, target] = content.split(/\r?\n/);
    if (port && target) return `ws://127.0.0.1:${port.trim()}${target.trim()}`;
    await sleep(100);
  }
  throw new Error('the browser did not start in time');
}
