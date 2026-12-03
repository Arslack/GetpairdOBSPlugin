import {
  FEATURED_SLOTS,
  msg,
  type CounterValue,
  type MatchPlayer,
  type Pairing,
  type Standing,
  type TournamentSnapshot,
} from '@texte-distant/shared';
import * as z from 'zod';
import { isJsonObject as isObject, scalarText, type JsonObject } from '../../util.js';
import { ProviderError } from '../types.js';

/**
 * Converts a getpaird overlay response (`/overlay/<token>/data`) into a `TournamentSnapshot`.
 * Lenient on purpose: a missing or oddly typed value becomes an empty value instead of
 * failing the whole poll. Only a response that is not a JSON object is rejected.
 */

/** Name of the site in user-facing messages. */
export const SITE = 'getpaird';

const jsonObject = z.record(z.string(), z.unknown());
const list = z.array(z.unknown());
const lenient = <T extends z.ZodType>(schema: T) => schema.nullish().catch(null);

const responseSchema = z.looseObject({
  tournament: lenient(jsonObject),
  round: lenient(jsonObject),
  featured_slots: lenient(z.union([jsonObject, list])),
  pairings: lenient(list),
  standings: lenient(list),
  life: lenient(z.union([jsonObject, list])),
});

export function normalizeGetpaird(raw: unknown, fetchedAt: Date): TournamentSnapshot {
  const parsed = responseSchema.safeParse(raw);
  if (!parsed.success) throw new ProviderError('PARSE', msg.provider.parse(SITE));
  const data = parsed.data;
  const tournament = data.tournament ?? {};
  const round = data.round ?? {};
  const featuredSlots = featuredSlotsOf(data.featured_slots);

  // Life is listed globally under "pairing:<id>"; featured slots also embed it, which is
  // used when the global list lacks the match (see `normalizePairing` for slots without id).
  const lifeMap: JsonObject = {};
  for (const item of Object.values(featuredSlots)) {
    if (!isObject(item)) continue;
    const id = toText(item['id']);
    if (id !== '' && isObject(item['life'])) lifeMap[`pairing:${id}`] = item['life'];
  }
  if (isObject(data.life)) Object.assign(lifeMap, data.life);

  const pairings: Pairing[] = [];
  (data.pairings ?? []).forEach((item, index) => {
    if (isObject(item)) pairings.push(normalizePairing(item, lifeMap, `#${index}`));
  });

  const featured: TournamentSnapshot['featured'] = { 1: null, 2: null, 3: null };
  for (const slot of FEATURED_SLOTS) {
    const item = featuredSlots[String(slot)];
    if (!isObject(item)) continue;
    // A fallback id of its own: `#<n>` already names the pairings of the list without id.
    const pairing = normalizePairing(item, lifeMap, `#featured-${slot}`);
    featured[slot] = pairing.id;
    // A featured match missing from `pairings` is still made available.
    if (!pairings.some((p) => p.id === pairing.id)) pairings.push(pairing);
  }

  const standings: Standing[] = [];
  (data.standings ?? []).forEach((item, index) => {
    if (!isObject(item)) return;
    standings.push({
      rank: toNumber(item['rank']) ?? index + 1,
      name: toText(item['name']),
      username: toText(item['username']),
      record: toText(item['record']),
      matchPoints: toNumber(item['match_points']),
    });
  });

  return {
    fetchedAt: fetchedAt.toISOString(),
    tournament: {
      name: toText(tournament['name']),
      game: toText(tournament['game']),
      format: toText(tournament['format']),
      status: toText(tournament['status']),
      twitchChannel: toText(tournament['twitch_channel']),
    },
    round: {
      number: toNumber(round['round_number']),
      label: toText(round['display_label']),
      status: toText(round['status']),
      timerEndsAt: toIsoDate(round['timer_ends_at']),
      timerPausedRemainingSec: toNumber(round['timer_paused_remaining']),
    },
    featured,
    pairings,
    standings,
    raw,
  };
}

/**
 * Featured slots by number ("1", "2", "3"). Sent as an object; a JSON array (PHP list) is
 * read in order, its first item being slot 1.
 */
function featuredSlotsOf(value: JsonObject | unknown[] | null | undefined): JsonObject {
  if (Array.isArray(value)) {
    return Object.fromEntries(value.map((item, index) => [String(index + 1), item]));
  }
  return value ?? {};
}

function normalizePairing(item: JsonObject, lifeMap: JsonObject, fallbackId: string): Pairing {
  const id = toText(item['id']) || fallbackId;
  const entry = lifeMap[`pairing:${id}`] ?? item['life'];
  const life = isObject(entry) ? entry : null;
  const bye = item['bye'] === true || item['bye'] === 1 || item['bye'] === 'true';
  const hasP2 = !bye && (toText(item['p2']) !== '' || toText(item['p2_id']) !== '');

  return {
    id,
    table: toText(item['table']) || null,
    status: toText(item['status']),
    bye,
    draws: toNumber(item['draws']),
    p1: normalizePlayer(item, 'p1', life),
    p2: hasP2 ? normalizePlayer(item, 'p2', life) : null,
  };
}

function normalizePlayer(
  item: JsonObject,
  side: 'p1' | 'p2',
  life: JsonObject | null,
): MatchPlayer {
  const id = toText(item[`${side}_id`]);
  return {
    id,
    name: toText(item[side]),
    username: toText(item[`${side}_username`]),
    score: toNumber(item[`${side}_score`]),
    record: toText(item[`${side}_record`]),
    archetype: toText(item[`${side}_archetype`]),
    counters: id === '' ? {} : countersFor(id, life),
  };
}

/** Every counter getpaird tracks for the player (life, poison…), matched on `registration_id`. */
function countersFor(playerId: string, life: JsonObject | null): Record<string, CounterValue> {
  const players = life?.['players'];
  if (!Array.isArray(players)) return {};
  const entry: unknown = players.find(
    (p: unknown) => isObject(p) && toText(p['registration_id']) === playerId,
  );
  if (!isObject(entry)) return {};

  const counters: Record<string, CounterValue> = {};
  for (const [key, value] of Object.entries(entry)) {
    if (key === 'registration_id') continue;
    if (typeof value === 'number' || typeof value === 'string' || value === null) {
      counters[key] = value;
    }
  }
  return counters;
}

function toText(value: unknown): string {
  return scalarText(value) ?? '';
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function toIsoDate(value: unknown): string | null {
  const text = toText(value);
  return text !== '' && !Number.isNaN(Date.parse(text)) ? text : null;
}
