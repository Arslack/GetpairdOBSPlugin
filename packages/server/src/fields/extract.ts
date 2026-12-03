import {
  computeRoundTimer,
  msg,
  PLAYER_FIELDS,
  PLAYERS,
  type GameProfile,
  type LineTemplates,
  type MatchPlayer,
  type Pairing,
  type Slot,
  type Standing,
  type TournamentSnapshot,
} from '@texte-distant/shared';
import { parseFieldId } from './catalog.js';

/** Pairing followed by a slot in this snapshot, `null` when the slot is empty or the table absent. */
export function findSlotPairing(slot: Slot, snapshot: TournamentSnapshot): Pairing | null {
  const { target } = slot;
  if (target.kind === 'table') {
    return snapshot.pairings.find((p) => p.table === target.table) ?? null;
  }
  const id = snapshot.featured[target.n];
  return id === null ? null : (snapshot.pairings.find((p) => p.id === id) ?? null);
}

export interface ExtractContext {
  snapshot: TournamentSnapshot;
  /** Pairing followed by each slot (`null`: none). */
  pairings: ReadonlyMap<string, Pairing | null>;
  profile: GameProfile;
  templates: LineTemplates;
  now: Date;
}

/**
 * Value of a field in the snapshot; `null` when the data is missing (an empty string is
 * missing too for the resolver). A bye's second player has no data at all.
 */
export function extractValue(fieldId: string, ctx: ExtractContext): string | null {
  const parsed = parseFieldId(fieldId);
  if (parsed === null) return null;
  const { snapshot } = ctx;
  switch (parsed.kind) {
    case 'raw':
      return rawValue(snapshot.raw, parsed.path);
    case 'global':
      return globalValue(parsed.id, ctx);
    case 'match': {
      const pairing = ctx.pairings.get(parsed.slotId);
      return pairing ? matchValue(pairing, parsed.field) : null;
    }
    case 'player': {
      const pairing = ctx.pairings.get(parsed.slotId);
      if (!pairing) return null;
      const player = pairing[parsed.side];
      return player === null ? null : playerValue(player, parsed.field, ctx.profile);
    }
  }
}

function globalValue(id: string, ctx: ExtractContext): string | null {
  const { tournament, round } = ctx.snapshot;
  switch (id) {
    case 'tournament.name':
      return tournament.name;
    case 'tournament.game':
      return tournament.game;
    case 'tournament.format':
      return tournament.format;
    case 'tournament.status':
      return tournament.status;
    case 'tournament.twitch_channel':
      return tournament.twitchChannel;
    case 'round.number':
      return round.number === null ? null : String(round.number);
    case 'round.label':
      return round.label;
    case 'round.status':
      return round.status;
    case 'round.timer':
      return computeRoundTimer(round, ctx.now).text;
    case 'list.pairings':
      return ctx.snapshot.pairings
        .map((p) => renderPairing(p, ctx.templates, ctx.profile))
        .join('\n');
    case 'list.standings':
      return ctx.snapshot.standings.map((s) => renderStanding(s, ctx.templates)).join('\n');
    default:
      return null;
  }
}

function matchValue(pairing: Pairing, field: string): string | null {
  switch (field) {
    case 'table':
      return pairing.table;
    case 'score':
      return `${pairing.p1.score ?? 0} - ${pairing.p2?.score ?? 0}`;
    case 'draws':
      return pairing.draws === null ? null : String(pairing.draws);
    case 'status':
      return pairing.status;
    case 'bye':
      return pairing.bye ? msg.fields.bye : '';
    default:
      return null;
  }
}

function playerValue(player: MatchPlayer, field: string, profile: GameProfile): string | null {
  switch (field) {
    case 'name':
      return player.name;
    case 'username':
      return player.username;
    case 'score':
      return player.score === null ? null : String(player.score);
    case 'record':
      return player.record;
    case 'archetype':
      return player.archetype;
  }
  const counter = profile.playerCounters.find((c) => c.key === field);
  const value = counter === undefined ? undefined : player.counters[counter.source];
  return value === undefined || value === null ? null : String(value);
}

/** Replaces `{name}` placeholders; unknown placeholders are left as they are. */
export function renderTemplate(template: string, values: Record<string, string>): string {
  return template.replace(/\{([a-z0-9_]+)\}/gi, (match, key: string) => values[key] ?? match);
}

function renderPairing(pairing: Pairing, templates: LineTemplates, profile: GameProfile): string {
  const values: Record<string, string> = {
    table: pairing.table ?? '',
    status: pairing.status,
    draws: String(pairing.draws ?? 0),
  };
  const fields = [...PLAYER_FIELDS, ...profile.playerCounters.map((c) => c.key)];
  for (const side of PLAYERS) {
    const player = pairing[side];
    for (const field of fields) {
      values[`${side}_${field}`] = (player && playerValue(player, field, profile)) ?? '';
    }
    values[side] = values[`${side}_name`] ?? '';
    values[`${side}_score`] = String(player?.score ?? 0); // "0 - 0" before any result
  }
  return renderTemplate(pairing.bye ? templates.pairingBye : templates.pairing, values);
}

function renderStanding(standing: Standing, templates: LineTemplates): string {
  return renderTemplate(templates.standing, {
    rank: String(standing.rank),
    name: standing.name,
    username: standing.username,
    record: standing.record,
    match_points: standing.matchPoints === null ? '' : String(standing.matchPoints),
  });
}

/** Simple value at `a.b.0.c` in the provider response; objects and arrays count as missing. */
export function rawValue(raw: unknown, rawPath: string): string | null {
  let current: unknown = raw;
  for (const key of rawPath.split('.')) {
    if (Array.isArray(current) && /^\d+$/.test(key)) current = current[Number(key)];
    else if (typeof current === 'object' && current !== null && !Array.isArray(current)) {
      current = (current as Record<string, unknown>)[key];
    } else return null;
  }
  if (typeof current === 'string') return current;
  if (typeof current === 'number' || typeof current === 'boolean') return String(current);
  return null;
}
