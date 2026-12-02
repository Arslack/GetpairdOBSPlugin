import type { TournamentSnapshot } from '@texte-distant/shared';
import { ProviderError, type ProviderInstance } from '../providers/types.js';

/** Minimal snapshot; `round` fields can be overridden. */
export function snapshot(round: Partial<TournamentSnapshot['round']> = {}): TournamentSnapshot {
  return {
    fetchedAt: new Date().toISOString(),
    tournament: { name: 'T', game: '', format: '', status: '', twitchChannel: '' },
    round: {
      number: 1,
      label: 'Round 1',
      status: 'active',
      timerEndsAt: null,
      timerPausedRemainingSec: null,
      ...round,
    },
    featured: { 1: null, 2: null, 3: null },
    pairings: [],
    standings: [],
    raw: {},
  };
}

type Step = TournamentSnapshot | ProviderError | (() => Promise<TournamentSnapshot>);

/** Provider instance answering with the given steps (the last one repeats), counting calls. */
export class FakeInstance implements ProviderInstance {
  calls = 0;
  concurrent = 0;
  maxConcurrent = 0;
  secrets: Record<string, string> = {};
  disposed = false;

  constructor(private readonly steps: Step[]) {}

  /** Like a real provider, gives up as soon as `signal` aborts. */
  async fetch(signal: AbortSignal): Promise<TournamentSnapshot> {
    const step = this.steps[Math.min(this.calls, this.steps.length - 1)];
    this.calls++;
    this.concurrent++;
    this.maxConcurrent = Math.max(this.maxConcurrent, this.concurrent);
    try {
      if (step === undefined) throw new Error('no step');
      if (step instanceof ProviderError) throw step;
      if (typeof step !== 'function') return step;
      const aborted = new Promise<never>((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason as Error), { once: true });
      });
      return await Promise.race([step(), aborted]);
    } finally {
      this.concurrent--;
    }
  }

  testConnection() {
    return Promise.resolve({ ok: true, message: 'ok' });
  }

  dispose(): Promise<void> {
    this.disposed = true;
    return Promise.resolve();
  }

  currentSecrets(): Record<string, string> {
    return this.secrets;
  }
}
