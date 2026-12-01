import { resolve } from 'node:path';
import { FEATURED_SLOTS, type Pairing, type TournamentSnapshot } from '@texte-distant/shared';

/**
 * getpaird configuration from a command-line target: an overlay URL (cookie read from the
 * GETPAIRD_COOKIE environment variable, never from the arguments) or a JSON file to replay,
 * relative to the folder where pnpm was launched.
 */
export function getpairdConfigFromTarget(target: string): Record<string, unknown> {
  return /^https?:\/\//i.test(target)
    ? { mode: 'live', url: target, cookie: process.env['GETPAIRD_COOKIE'] ?? '' }
    : { mode: 'replay', replayFile: resolve(process.env['INIT_CWD'] ?? process.cwd(), target) };
}

/** Featured matches, by slot. */
export function featuredPairings(
  snapshot: TournamentSnapshot,
): { slot: (typeof FEATURED_SLOTS)[number]; pairing: Pairing }[] {
  return FEATURED_SLOTS.flatMap((slot) => {
    const pairing = snapshot.pairings.find((p) => p.id === snapshot.featured[slot]);
    return pairing === undefined ? [] : [{ slot, pairing }];
  });
}
