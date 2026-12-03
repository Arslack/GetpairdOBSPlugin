import path from 'node:path';
import { fieldValueSchema, msg } from '@texte-distant/shared';
import { z } from 'zod';
import { errorDetail } from '../util.js';
import { readFileIfExists, SerialQueue, writeFileAtomic } from './files.js';

export const STATE_FILE = 'state.json';

const stationStateSchema = z.object({
  /** Profile used last, so that a restart without snapshot keeps the same fields. */
  profileId: z.string().nullable().default(null),
  roundNumber: z.number().nullable().default(null),
  slots: z
    .record(z.string(), z.object({ pairingId: z.string().nullable(), awaitingChoice: z.boolean() }))
    .default({}),
  values: z.record(z.string(), fieldValueSchema).default({}),
  /** Values typed in answer to a "required field" prompt; forgotten with the match. */
  answers: z.record(z.string(), z.string()).default({}),
});
export type StationState = z.output<typeof stationStateSchema>;

const stateFileSchema = z.object({
  version: z.literal(1),
  stations: z.record(z.string(), stationStateSchema).default({}),
});
type StateFile = z.output<typeof stateFileSchema>;

/**
 * Last displayed values of each station (`state.json`), so that "keep the last value" also
 * works after a restart during an outage. Writes are grouped (at most one every `delayMs`).
 * An unreadable file is only a warning: the values are rebuilt from the site.
 */
export class StateStore {
  private readonly queue = new SerialQueue();
  private timer: NodeJS.Timeout | null = null;

  private constructor(
    private readonly file: string,
    private data: StateFile,
    /** French message when the file had to be ignored. */
    readonly warning: string | null,
    private readonly delayMs: number,
  ) {}

  static async open(dataDir: string, { delayMs = 5_000 } = {}): Promise<StateStore> {
    const file = path.join(dataDir, STATE_FILE);
    const empty: StateFile = { version: 1, stations: {} };
    try {
      const content = await readFileIfExists(file);
      if (content === undefined) return new StateStore(file, empty, null, delayMs);
      const data = stateFileSchema.parse(JSON.parse(content.toString('utf8')));
      return new StateStore(file, data, null, delayMs);
    } catch (error) {
      const warning = msg.storage.stateIgnored(file, errorDetail(error));
      return new StateStore(file, empty, warning, delayMs);
    }
  }

  get(stationId: string): StationState | undefined {
    return this.data.stations[stationId];
  }

  /** Records the state of a station (`undefined`: forget it); written within `delayMs`. */
  set(stationId: string, state: StationState | undefined): void {
    const others = Object.entries(this.data.stations).filter(([id]) => id !== stationId);
    const stations = Object.fromEntries(
      state === undefined ? others : [...others, [stationId, state] as const],
    );
    this.data = { ...this.data, stations };
    this.timer ??= setTimeout(() => void this.flush().catch(() => undefined), this.delayMs);
    this.timer.unref();
  }

  /** Writes now what is pending. */
  async flush(): Promise<void> {
    if (this.timer === null) {
      // Nothing pending, but a write started by the timer may still be running.
      await this.queue.run(() => Promise.resolve());
      return;
    }
    clearTimeout(this.timer);
    this.timer = null;
    const content = `${JSON.stringify(this.data)}\n`;
    await this.queue.run(() => writeFileAtomic(this.file, content));
  }
}
