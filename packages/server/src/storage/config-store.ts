import path from 'node:path';
import { fr, sourceSchema, type Source } from '@texte-distant/shared';
import { z } from 'zod';
import { readFileIfExists, SerialQueue, StorageError, writeFileAtomic } from './files.js';

export const CONFIG_FILE = 'config.json';

const configFileSchema = z.object({
  version: z.literal(1),
  sources: z.array(sourceSchema).default([]),
});
type ConfigFile = z.output<typeof configFileSchema>;

/** Non-secret settings (`config.json`): the Sources for now, postes and slots from M3. */
export class ConfigStore {
  private readonly queue = new SerialQueue();

  private constructor(
    private readonly file: string,
    private data: ConfigFile,
  ) {}

  static async open(dataDir: string): Promise<ConfigStore> {
    const file = path.join(dataDir, CONFIG_FILE);
    const content = await readFileIfExists(file);
    if (content === undefined) return new ConfigStore(file, { version: 1, sources: [] });

    let json: unknown;
    try {
      json = JSON.parse(content.toString('utf8'));
    } catch (error) {
      throw new StorageError(fr.storage.unreadable(file, (error as Error).message), {
        cause: error,
      });
    }
    const parsed = configFileSchema.safeParse(json);
    if (!parsed.success) {
      throw new StorageError(fr.storage.unreadable(file, z.prettifyError(parsed.error)));
    }
    return new ConfigStore(file, parsed.data);
  }

  get sources(): readonly Source[] {
    return this.data.sources;
  }

  /** Replaces the list of Sources and writes the file. */
  saveSources(sources: readonly Source[]): Promise<void> {
    this.data = { ...this.data, sources: [...sources] };
    const content = `${JSON.stringify(this.data, null, 2)}\n`;
    return this.queue.run(() => writeFileAtomic(this.file, content));
  }
}
