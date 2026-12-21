import { msg } from '@texte-distant/shared';
import { UserError } from '../util.js';

/** Server settings, from environment variables or `server.env` (PLAN.md §17). */
export interface ServerSettings {
  /** `127.0.0.1` by default (this PC only); `0.0.0.0` opens it to the local network. */
  host: string;
  port: number;
  /** Password of the first administrator, `admin`, created while no account exists. */
  dockPassword: string | null;
  /** Server names accepted in `Host` besides IP addresses, `localhost` and this PC's name. */
  allowedHosts: string[];
  /** Folder of the dock build (`TEXTE_DISTANT_DOCK_DIR`); `undefined`: the one shipped (`appFiles()`). */
  dockDir: string | undefined;
  /** Look for a newer release on GitHub (`TEXTE_DISTANT_UPDATE_CHECK`, `on` by default). */
  checkUpdates: boolean;
}

export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_PORT = 8787;

/** Wrong server setting; see `UserError`. */
export class SettingsError extends UserError {
  override readonly name = 'SettingsError';
}

export function readServerSettings(env: NodeJS.ProcessEnv = process.env): ServerSettings {
  const host = env['TEXTE_DISTANT_HOST']?.trim() || DEFAULT_HOST;
  const portText = env['TEXTE_DISTANT_PORT']?.trim();
  const port = portText ? Number(portText) : DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new SettingsError(msg.server.invalidPort(portText ?? ''));
  }
  const dockPassword = env['TEXTE_DISTANT_DOCK_PASSWORD'] || null;
  const allowedHosts = (env['TEXTE_DISTANT_ALLOWED_HOSTS'] ?? '')
    .split(',')
    .map((name) => name.trim().toLowerCase())
    .filter((name) => name !== '');
  const dockDir = env['TEXTE_DISTANT_DOCK_DIR']?.trim() || undefined;
  const updateCheck = env['TEXTE_DISTANT_UPDATE_CHECK']?.trim().toLowerCase() || 'on';
  if (updateCheck !== 'on' && updateCheck !== 'off') {
    throw new SettingsError(msg.server.invalidUpdateCheck(updateCheck));
  }
  return { host, port, dockPassword, allowedHosts, dockDir, checkUpdates: updateCheck === 'on' };
}

/** The server answers other PCs (not only this one). */
export function isOpenToNetwork(host: string): boolean {
  return !['127.0.0.1', 'localhost', '::1'].includes(host);
}

/**
 * Addresses of the server: the one it listens on, and the one to open on this PC (listening on
 * every address, the server is reached through `127.0.0.1`).
 */
export function serverUrls(settings: Pick<ServerSettings, 'host' | 'port'>): {
  listening: string;
  local: string;
} {
  const shown = settings.host.includes(':') ? `[${settings.host}]` : settings.host;
  const everywhere = settings.host === '0.0.0.0' || settings.host === '::';
  return {
    listening: `http://${shown}:${settings.port}`,
    local: `http://${everywhere ? DEFAULT_HOST : shown}:${settings.port}`,
  };
}
