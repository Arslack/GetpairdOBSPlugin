import { existsSync } from 'node:fs';
import path from 'node:path';

const LINUX_NAMES = [
  'google-chrome-stable',
  'google-chrome',
  'chromium',
  'chromium-browser',
  'microsoft-edge-stable',
  'microsoft-edge',
];

/**
 * Chromium-based browser used for the getpaird login window: `TEXTE_DISTANT_BROWSER` if set,
 * otherwise Chrome (preferred), Chromium, then Edge (always present on Windows) as a fallback.
 * `null` when none is found.
 */
export function findBrowser(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  exists: (file: string) => boolean = existsSync,
): string | null {
  const override = env['TEXTE_DISTANT_BROWSER']?.trim();
  if (override) return exists(override) ? override : null;
  return candidates(env, platform).find((file) => exists(file)) ?? null;
}

function candidates(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string[] {
  if (platform === 'win32') {
    const bases = [env['ProgramFiles(x86)'], env['ProgramFiles'], env['LOCALAPPDATA']].filter(
      (base): base is string => base !== undefined && base !== '',
    );
    return [
      ...bases.map((base) =>
        path.win32.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      ),
      ...bases.map((base) =>
        path.win32.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      ),
    ];
  }
  if (platform === 'darwin') {
    return [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    ];
  }
  const dirs = (env['PATH'] ?? '').split(':').filter((dir) => dir !== '');
  return LINUX_NAMES.flatMap((name) => dirs.map((dir) => path.posix.join(dir, name)));
}
