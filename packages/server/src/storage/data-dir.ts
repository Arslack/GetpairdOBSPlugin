import { homedir } from 'node:os';
import path from 'node:path';

/**
 * Folder holding config.json, secrets.json, secret.key and the browser profiles:
 * `TEXTE_DISTANT_DATA_DIR` if set, otherwise
 * - Windows: `%APPDATA%\TexteDistant`
 * - macOS: `~/Library/Application Support/TexteDistant`
 * - Linux: `$XDG_DATA_HOME/texte-distant` (default `~/.local/share/texte-distant`)
 */
export function resolveDataDir(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  home: string = homedir(),
): string {
  const p = platform === 'win32' ? path.win32 : path.posix;
  const override = env['TEXTE_DISTANT_DATA_DIR'];
  if (override !== undefined && override.trim() !== '') return p.resolve(override.trim());
  if (platform === 'win32') {
    return p.join(env['APPDATA'] ?? p.join(home, 'AppData', 'Roaming'), 'TexteDistant');
  }
  if (platform === 'darwin') return p.join(home, 'Library', 'Application Support', 'TexteDistant');
  return p.join(env['XDG_DATA_HOME'] ?? p.join(home, '.local', 'share'), 'texte-distant');
}
