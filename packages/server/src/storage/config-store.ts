import path from 'node:path';
import { msg, sourceSchema, stationSchema, type Source, type Station } from '@texte-distant/shared';
import { z } from 'zod';
import { errorDetail } from '../util.js';
import { readFileIfExists, SerialQueue, StorageError, writeFileAtomic } from './files.js';

export const CONFIG_FILE = 'config.json';

const configFileSchema = z.object({
  version: z.literal(1),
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
      return new ConfigStore(file, { version: 1, sources: [], stations: [] });
    }

    try {
      return new ConfigStore(file, configFileSchema.parse(JSON.parse(content.toString('utf8'))));
    } catch (error) {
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
      return Promise.reject(new StorageError(msg.sources.notFound(orphan.sourceId)));
    }
    return this.save({ ...this.data, stations: [...stations] });
  }

  private save(data: ConfigFile): Promise<void> {
    this.data = data;
    const content = `${JSON.stringify(data, null, 2)}\n`;
    return this.queue.run(() => writeFileAtomic(this.file, content));
  }
}
