import type { TournamentSnapshot } from './models.js';

/** Round timer as displayed, recomputed every second by the server (PLAN.md §6.3). */
export interface RoundTimer {
  /** Remaining whole seconds, `null` when the round has no timer. */
  remainingSec: number | null;
  /** `mm:ss` (minutes may exceed 59), empty when the round has no timer. */
  text: string;
  paused: boolean;
}

/** A round is running when it is active and its timer is not paused. */
export function isRoundRunning(
  round: Pick<TournamentSnapshot['round'], 'status' | 'timerPausedRemainingSec'>,
): boolean {
  return round.status === 'active' && round.timerPausedRemainingSec === null;
}

/** `mm:ss` with minutes that may exceed 59; negative values count as 0. */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * Paused round → frozen remaining time; otherwise `timerEndsAt - now`, floored at 0.
 * Keeps counting from the last known end time while the site is unreachable.
 */
export function computeRoundTimer(
  round: Pick<TournamentSnapshot['round'], 'timerEndsAt' | 'timerPausedRemainingSec'>,
  now: Date,
): RoundTimer {
  if (round.timerPausedRemainingSec !== null) {
    const remainingSec = Math.max(0, Math.floor(round.timerPausedRemainingSec));
    return { remainingSec, text: formatDuration(remainingSec), paused: true };
  }
  const endsAt = round.timerEndsAt === null ? NaN : Date.parse(round.timerEndsAt);
  if (Number.isNaN(endsAt)) return { remainingSec: null, text: '', paused: false };
  // Ceil so that "00:00" only shows once the end time is really reached.
  const remainingSec = Math.max(0, Math.ceil((endsAt - now.getTime()) / 1000));
  return { remainingSec, text: formatDuration(remainingSec), paused: false };
}
