import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

/** Command opening `url` in the default browser. */
export function openCommand(url: string, platform: NodeJS.Platform = process.platform) {
  if (platform === 'win32')
    return { command: 'rundll32', args: ['url.dll,FileProtocolHandler', url] };
  if (platform === 'darwin') return { command: 'open', args: [url] };
  return { command: 'xdg-open', args: [url] };
}

/** The server answers on `serverUrl`. */
export async function answers(serverUrl: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    return (await fetcher(`${serverUrl}/api/health`, { signal: AbortSignal.timeout(1000) })).ok;
  } catch {
    return false;
  }
}

export interface OpenDockOptions {
  fetch?: typeof fetch;
  /** How long to wait for a server that is starting (shortcuts at login, after install). */
  waitMs?: number;
  open?: (url: string) => void;
}

/**
 * `texte-distant --open-dock`: opens the dock of this PC's server in the browser, at the port of
 * its settings, so that shortcuts never hold a port. Waits a little for a server still starting;
 * returns `false` when it never answered (the dock is opened anyway).
 */
export async function openDock(serverUrl: string, options: OpenDockOptions = {}): Promise<boolean> {
  const { fetch: fetcher = fetch, waitMs = 10_000, open = openInBrowser } = options;
  const until = Date.now() + waitMs;
  let up = await answers(serverUrl, fetcher);
  while (!up && Date.now() < until) {
    await sleep(500);
    up = await answers(serverUrl, fetcher);
  }
  open(`${serverUrl}/dock/`);
  return up;
}

function openInBrowser(url: string): void {
  const { command, args } = openCommand(url);
  // A missing command (no xdg-open) must not crash: the address is already in the console.
  spawn(command, args, { detached: true, stdio: 'ignore' })
    .on('error', () => undefined)
    .unref();
}
