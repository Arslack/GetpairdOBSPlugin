import path from 'node:path';
import { parseEnv } from 'node:util';
import type { ServerSettingsView } from '@texte-distant/shared';
import { readFileIfExists, SerialQueue, writeFileAtomic } from './files.js';

/** Settings file of the server, in its data folder: `NAME=value` lines (PLAN.md §17). */
export const SETTINGS_FILE = 'server.env';

/**
 * Reads `<dataDir>/server.env`: the same `TEXTE_DISTANT_*` names as the environment variables;
 * other names are ignored. Returns `null` when there is none. `TEXTE_DISTANT_DATA_DIR` is left
 * out: the file is already in that folder.
 */
export async function readSettingsFile(dataDir: string): Promise<Record<string, string> | null> {
  const text = await readText(dataDir);
  if (text === null) return null;
  const values: Record<string, string> = {};
  for (const [name, value] of Object.entries(parseEnv(text))) {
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

/** Text of `server.env`, without the BOM that Notepad or the Windows installer may write. */
async function readText(dataDir: string): Promise<string | null> {
  const content = await readFileIfExists(path.join(dataDir, SETTINGS_FILE));
  return content === undefined ? null : content.toString('utf8').replace(/^\uFEFF/, '');
}

/**
 * `text` with `NAME=value`: the line of that name that counts (the last one) is replaced, or one
 * is added; comments and other settings are kept as written.
 */
export function withSetting(text: string, name: string, value: string): string {
  const lines = text === '' ? [] : text.replace(/\r?\n$/, '').split(/\r?\n/);
  const line = `${name}=${value}`;
  const index = lines.findLastIndex((l) => new RegExp(`^\\s*${name}\\s*=`).test(l));
  if (index >= 0) lines[index] = line;
  else lines.push(line);
  return `${lines.join('\n')}\n`;
}

const PORT = 'TEXTE_DISTANT_PORT';

/** The port of the server, read and written by the dock (Settings page) in `server.env`. */
export class ServerSettingsFile {
  private readonly writes = new SerialQueue();

  /**
   * @param runningPort port the server listens on now.
   * @param portFromEnvironment `TEXTE_DISTANT_PORT` is set outside the file: it wins.
   */
  constructor(
    readonly dataDir: string,
    private readonly runningPort: number,
    private readonly portFromEnvironment: boolean,
  ) {}

  get file(): string {
    return path.join(this.dataDir, SETTINGS_FILE);
  }

  async view(): Promise<ServerSettingsView> {
    const saved = Number((await readSettingsFile(this.dataDir))?.[PORT]);
    return {
      port: this.runningPort,
      savedPort: Number.isInteger(saved) && saved >= 1 && saved <= 65_535 ? saved : null,
      file: this.file,
      portFromEnvironment: this.portFromEnvironment,
    };
  }

  /** Writes the port for the next start of the server. */
  async setPort(port: number): Promise<ServerSettingsView> {
    await this.writes.run(async () => {
      const text = (await readText(this.dataDir)) ?? '';
      await writeFileAtomic(this.file, withSetting(text, PORT, String(port)));
    });
    return this.view();
  }
}
