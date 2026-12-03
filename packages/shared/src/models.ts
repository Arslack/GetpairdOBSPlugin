import * as z from 'zod';

/**
 * Normalized tournament models (PLAN.md §7). Every provider converts the pairing site's
 * response into a `TournamentSnapshot`; fields the models do not cover stay reachable via `raw`.
 */

/** Featured-match slots exposed by pairing overlays. */
export const FEATURED_SLOTS = [1, 2, 3] as const;
export type FeaturedSlot = (typeof FEATURED_SLOTS)[number];

/** Value of a per-player counter (life, poison…); the game profile decides which ones matter. */
export const counterValueSchema = z.union([z.number(), z.string(), z.null()]);
export type CounterValue = z.infer<typeof counterValueSchema>;

export const matchPlayerSchema = z.object({
  id: z.string(),
  name: z.string(),
  username: z.string(),
  score: z.number().nullable(),
  record: z.string(),
  archetype: z.string(),
  counters: z.record(z.string(), counterValueSchema),
});
export type MatchPlayer = z.infer<typeof matchPlayerSchema>;

export const pairingSchema = z.object({
  id: z.string(),
  table: z.string().nullable(),
  status: z.string(),
  bye: z.boolean(),
  draws: z.number().nullable(),
  p1: matchPlayerSchema,
  /** `null` for a bye. */
  p2: matchPlayerSchema.nullable(),
});
export type Pairing = z.infer<typeof pairingSchema>;

export const standingSchema = z.object({
  rank: z.number(),
  name: z.string(),
  username: z.string(),
  record: z.string(),
  matchPoints: z.number().nullable(),
});
export type Standing = z.infer<typeof standingSchema>;

export const tournamentSnapshotSchema = z.object({
  /** ISO date of the successful fetch. */
  fetchedAt: z.string(),
  tournament: z.object({
    name: z.string(),
    game: z.string(),
    format: z.string(),
    status: z.string(),
    twitchChannel: z.string(),
  }),
  round: z.object({
    number: z.number().nullable(),
    label: z.string(),
    status: z.string(),
    /** ISO date at which the round timer ends, if any. */
    timerEndsAt: z.string().nullable(),
    /** Frozen remaining time while the round timer is paused. */
    timerPausedRemainingSec: z.number().nullable(),
  }),
  /** Pairing id shown in each featured slot. */
  featured: z.object({
    1: z.string().nullable(),
    2: z.string().nullable(),
    3: z.string().nullable(),
  }),
  pairings: z.array(pairingSchema),
  standings: z.array(standingSchema),
  /** Untouched provider response, for "JSON path" fields. */
  raw: z.unknown(),
});
export type TournamentSnapshot = z.infer<typeof tournamentSnapshotSchema>;

/** Pairing shown in a getpaird featured slot (1, 2 or 3), `null` when the slot is empty. */
export function featuredPairing(snapshot: TournamentSnapshot, n: FeaturedSlot): Pairing | null {
  const id = snapshot.featured[n];
  return id === null ? null : (snapshot.pairings.find((p) => p.id === id) ?? null);
}
