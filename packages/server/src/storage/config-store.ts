import path from 'node:path';
import {
  DEFAULT_TEMPLATES,
  LANGUAGES,
  msg,
  sourceSchema,
  stationSchema,
  type Source,
  type Station,
} from '@texte-distant/shared';
import * as z from 'zod';
import { errorDetail, isJsonObject, NOT_FOUND } from '../util.js';
import { readFileIfExists, SerialQueue, StorageError, writeFileAtomic } from './files.js';

/** Copy of a `config.json` of an older version, kept before its migration (going back). */
export function configCopyFile(version: number): string {
  return `config.v${version}.json`;
}

export const CONFIG_FILE = 'config.json';

/** Version 2: a station template equal to a built-in one is no longer saved (it follows the language). */
const CONFIG_VERSION = 2;

const configFileSchema = z.object({
  version: z.literal(CONFIG_VERSION),
  sources: z.array(sourceSchema).default([]),
  stations: z.array(stationSchema).default([]),
});
type ConfigFile = z.output<typeof configFileSchema>;

/** Non-secret settings (`config.json`): the Sources and the stations with their slots. */
export class ConfigStore {
  private readonly queue = new SerialQueue();

  private constructor(
    private readonly file: string,
    private data: ConfigFile,
  ) {}

  static async open(dataDir: string): Promise<ConfigStore> {
    const file = path.join(dataDir, CONFIG_FILE);
    const content = await readFileIfExists(file);
    if (content === undefined) {
      return new ConfigStore(file, { version: CONFIG_VERSION, sources: [], stations: [] });
    }

    let raw: unknown;
    try {
      raw = JSON.parse(content.toString('utf8'));
    } catch (error) {
      throw new StorageError(msg.storage.unreadable(file, errorDetail(error)), { cause: error });
    }
    const version = isJsonObject(raw) ? raw['version'] : undefined;
    if (typeof version === 'number' && version > CONFIG_VERSION) {
      const copy = path.join(dataDir, configCopyFile(CONFIG_VERSION));
      throw new StorageError(msg.storage.newerConfig(file, copy));
    }
    try {
      const store = new ConfigStore(file, configFileSchema.parse(migrateConfig(raw)));
      // An older server can be put back with the file it knew (the next save writes the new one).
      if (typeof version === 'number' && version < CONFIG_VERSION) {
        const copy = path.join(dataDir, configCopyFile(version));
        if ((await readFileIfExists(copy)) === undefined) await writeFileAtomic(copy, content);
      }
      return store;
    } catch (error) {
      if (error instanceof StorageError) throw error;
      throw new StorageError(msg.storage.unreadable(file, errorDetail(error)), { cause: error });
    }
  }

  get sources(): readonly Source[] {
    return this.data.sources;
  }

  get stations(): readonly Station[] {
    return this.data.stations;
  }

  /** Replaces the list of Sources and writes the file; a Source used by a station stays. */
  saveSources(sources: readonly Source[]): Promise<void> {
    // Only the Sources removed now are checked (a hand-edited file may hold other orphans).
    const removed = (id: string) =>
      this.data.sources.some((s) => s.id === id) && !sources.some((s) => s.id === id);
    const users = this.data.stations.filter((st) => removed(st.sourceId));
    if (users.length > 0) {
      const names = users.map((st) => st.name).join(', ');
      return Promise.reject(new StorageError(msg.stations.sourceInUse(names)));
    }
    return this.save({ ...this.data, sources: [...sources] });
  }

  /** Replaces the list of stations and writes the file; each must use a known Source. */
  saveStations(stations: readonly Station[]): Promise<void> {
    const orphan = stations.find((st) => !this.data.sources.some((s) => s.id === st.sourceId));
    if (orphan !== undefined) {
      return Promise.reject(
        new StorageError(msg.sources.notFound(orphan.sourceId), { code: NOT_FOUND }),
      );
    }
    return this.save({ ...this.data, stations: [...stations] });
  }

  /** Applied at once (later saves build on it), undone if the file could not be written. */
  private async save(data: ConfigFile): Promise<void> {
    const previous = this.data;
    this.data = data;
    const content = `${JSON.stringify(data, null, 2)}\n`;
    try {
      await this.queue.run(() => writeFileAtomic(this.file, content));
    } catch (error) {
      if (this.data === data) this.data = previous;
      throw error;
    }
  }
}

/**
 * Brings an older `config.json` to the current version (in memory; written by the next save).
 * 1 → 2: station templates equal to a built-in template are dropped, so they follow the language.
 */
export function migrateConfig(raw: unknown): unknown {
  if (!isJsonObject(raw) || raw['version'] !== 1) return raw;
  const stations = Array.isArray(raw['stations']) ? raw['stations'] : [];
  return {
    ...raw,
    version: 2,
    stations: stations.map((station: unknown) => {
      if (!isJsonObject(station) || !isJsonObject(station['templates'])) return station;
      const templates = Object.fromEntries(
        Object.entries(station['templates']).filter(
          ([key, value]) =>
            !LANGUAGES.some((l) =>
              Object.entries(DEFAULT_TEMPLATES[l]).some(([k, v]) => k === key && v === value),
            ),
        ),
      );
      return { ...station, templates };
    }),
  };
}
