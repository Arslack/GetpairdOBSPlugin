import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseEnv } from 'node:util';

/** Settings file of the server, in its data folder: `NAME=value` lines (PLAN.md §17). */
export const SETTINGS_FILE = 'server.env';

/**
 * Reads `<dataDir>/server.env`: the same `TEXTE_DISTANT_*` names as the environment variables.
 * Returns `null` when there is none. `TEXTE_DISTANT_DATA_DIR` is left out: the file is already
 * in that folder.
 */
export async function readSettingsFile(dataDir: string): Promise<Record<string, string> | null> {
  let text: string;
  try {
    text = await readFile(path.join(dataDir, SETTINGS_FILE), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  const values: Record<string, string> = {};
  for (const [name, value] of Object.entries(parseEnv(text))) {
    if (name !== 'TEXTE_DISTANT_DATA_DIR' && value !== undefined) values[name] = value;
  }
  return values;
}

/** Adds the file values to `env`; a variable already set wins over the file. */
export function applySettings(env: NodeJS.ProcessEnv, values: Record<string, string>): void {
  for (const [name, value] of Object.entries(values)) env[name] ??= value;
}
