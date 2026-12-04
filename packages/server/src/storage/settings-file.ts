import path from 'node:path';
import { parseEnv } from 'node:util';
import { readFileIfExists } from './files.js';

/** Settings file of the server, in its data folder: `NAME=value` lines (PLAN.md §17). */
export const SETTINGS_FILE = 'server.env';

/**
 * Reads `<dataDir>/server.env`: the same `TEXTE_DISTANT_*` names as the environment variables;
 * other names are ignored. Returns `null` when there is none. `TEXTE_DISTANT_DATA_DIR` is left
 * out: the file is already in that folder.
 */
export async function readSettingsFile(dataDir: string): Promise<Record<string, string> | null> {
  const content = await readFileIfExists(path.join(dataDir, SETTINGS_FILE));
  if (content === undefined) return null;
  const values: Record<string, string> = {};
  for (const [name, value] of Object.entries(parseEnv(content.toString('utf8')))) {
    const own = name.startsWith('TEXTE_DISTANT_') && name !== 'TEXTE_DISTANT_DATA_DIR';
    if (own && value !== undefined) values[name] = value;
  }
  return values;
}

/**
 * Adds the file values to `env`; a variable already set wins (an empty one counts as not set, as
 * for the settings). Returns the names added.
 */
export function applySettings(env: NodeJS.ProcessEnv, values: Record<string, string>): string[] {
  const added = Object.keys(values).filter((name) => !env[name]?.trim());
  for (const name of added) env[name] = values[name];
  return added;
}
