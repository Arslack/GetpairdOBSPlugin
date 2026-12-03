import { tournamentSnapshotSchema } from '@texte-distant/shared';
import { describe, expect, it } from 'vitest';
import { ProviderError } from '../types.js';
import { normalizeGetpaird } from './normalize.js';
import { loadFixture } from './test-helpers.js';

const NOW = new Date('2026-10-30T13:40:00Z');
const FIXTURE = 'round-active-life.json';

function normalize(raw: unknown) {
  return normalizeGetpaird(raw, NOW);
}

function pairingsOf(raw: Record<string, unknown>): Record<string, unknown>[] {
  return raw['pairings'] as Record<string, unknown>[];
}

describe('normalizeGetpaird — real response (round in progress, life tracked)', () => {
  const raw = loadFixture(FIXTURE);
  const snapshot = normalize(raw);

  it('matches the shared snapshot schema', () => {
    expect(tournamentSnapshotSchema.safeParse(snapshot).success).toBe(true);
  });

  it('reads the tournament and the round', () => {
    expect(snapshot.fetchedAt).toBe('2026-10-30T13:40:00.000Z');
    expect(snapshot.tournament).toEqual({
      name: 'Tournoi test DC - #1',
      game: 'Magic: The Gathering',
      format: 'Duel Commander',
      status: 'in_progress',
      twitchChannel: '',
    });
    expect(snapshot.round).toEqual({
      number: 2,
      label: 'Round 2',
      status: 'active',
      timerEndsAt: '2026-10-30T14:07:48+00:00',
      timerPausedRemainingSec: null,
    });
  });

  it('maps the featured slots to pairing ids', () => {
    expect(snapshot.featured).toEqual({ 1: null, 2: '196516', 3: null });
  });

  it('keeps every pairing once, in order', () => {
    expect(snapshot.pairings.map((p) => p.table)).toEqual([
      '255',
      '256',
      '257',
      '258',
      '259',
      '260',
      '261',
      '262',
    ]);
    expect(snapshot.pairings[1]).toEqual({
      id: '196515',
      table: '256',
      status: 'reported',
      bye: false,
      draws: 0,
      p1: {
        id: '52767',
        name: 'chloelefevre',
        username: '',
        score: 1,
        record: '1-0',
        archetype: '',
        counters: {},
      },
      p2: {
        id: '52758',
        name: 'Hélène Gérard',
        username: 'Solistice',
        score: 2,
        record: '1-0',
        archetype: '',
        counters: {},
      },
    });
  });

  it('attaches life counters to the right player by registration id', () => {
    const featured = snapshot.pairings.find((p) => p.id === '196516');
    expect(featured?.p1.name).toBe('Denis Moreau');
    expect(featured?.p1.counters).toEqual({ life: 20, poison: 0 });
    expect(featured?.p2?.name).toBe("Fl4m'E");
    expect(featured?.p2?.counters).toEqual({ life: 14, poison: 0 });
  });

  it('reads the standings', () => {
    expect(snapshot.standings).toHaveLength(16);
    expect(snapshot.standings[0]).toEqual({
      rank: 1,
      name: 'gamer42#abcdef',
      username: '',
      record: '1-0',
      matchPoints: 3,
    });
    expect(snapshot.standings[6]?.username).toBe('Solistice');
  });

  it('keeps the untouched response in raw', () => {
    expect(snapshot.raw).toBe(raw);
  });
});

describe('normalizeGetpaird — variants', () => {
  it('gives empty counters when life is not tracked (life: [])', () => {
    const raw = loadFixture(FIXTURE);
    raw['life'] = [];
    const slots = raw['featured_slots'] as Record<string, Record<string, unknown> | null>;
    delete slots['2']?.['life'];
    const snapshot = normalize(raw);
    for (const pairing of snapshot.pairings) {
      expect(pairing.p1.counters).toEqual({});
      expect(pairing.p2?.counters).toEqual({});
    }
  });

  it('falls back to the life embedded in a featured slot', () => {
    const raw = loadFixture(FIXTURE);
    raw['life'] = [];
    const featured = normalize(raw).pairings.find((p) => p.id === '196516');
    expect(featured?.p2?.counters).toEqual({ life: 14, poison: 0 });
  });

  it('keeps the embedded life of featured matches that have no id, without mixing them', () => {
    const lifeOf = (p1: number, p2: number) => ({
      players: [
        { registration_id: 1, life: p1 },
        { registration_id: 2, life: p2 },
      ],
    });
    const match = { p1_id: 1, p2_id: 2, p1: 'A', p2: 'B' };
    const snapshot = normalize({
      featured_slots: {
        1: { ...match, life: lifeOf(20, 18) },
        2: { ...match, life: lifeOf(7, 3) },
      },
    });
    const counters = snapshot.pairings.map((p) => [p.p1.counters, p.p2?.counters]);
    expect(counters).toEqual([
      [{ life: 20 }, { life: 18 }],
      [{ life: 7 }, { life: 3 }],
    ]);
  });

  it('never confuses a featured match without id with a listed one without id', () => {
    const snapshot = normalize({
      pairings: [null, { table: 3, p1: 'Listed', p2: 'X' }],
      featured_slots: { 1: { table: 7, p1: 'Featured', p2: 'Y' } },
    });
    const id = snapshot.featured[1];
    expect(snapshot.pairings.find((p) => p.id === id)?.p1.name).toBe('Featured');
    expect(snapshot.pairings).toHaveLength(2);
  });

  it('reads featured slots sent as a JSON array, the first item being slot 1', () => {
    const snapshot = normalize({
      pairings: [
        { id: 'a', p1: 'A', p2: 'B' },
        { id: 'b', p1: 'C', p2: 'D' },
      ],
      featured_slots: [{ id: 'b', p1: 'C', p2: 'D' }, null, { id: 'a', p1: 'A', p2: 'B' }],
    });
    expect(snapshot.featured).toEqual({ 1: 'b', 2: null, 3: 'a' });
  });

  it('keeps every counter getpaird sends, not only life and poison', () => {
    const raw = loadFixture(FIXTURE);
    const life = raw['life'] as Record<string, { players: Record<string, unknown>[] }>;
    const player = life['pairing:196516']?.players[0];
    if (player) player['commander_damage'] = 7;
    const featured = normalize(raw).pairings.find((p) => p.id === '196516');
    expect(featured?.p1.counters).toEqual({ life: 20, poison: 0, commander_damage: 7 });
  });

  it('reads a paused round timer', () => {
    const raw = loadFixture(FIXTURE);
    raw['round'] = { ...(raw['round'] as object), status: 'paused', timer_paused_remaining: 754 };
    expect(normalize(raw).round).toMatchObject({ status: 'paused', timerPausedRemainingSec: 754 });
  });

  it('handles the time between two rounds (no round, no featured match)', () => {
    const raw = loadFixture(FIXTURE);
    raw['round'] = null;
    raw['featured_slots'] = [];
    const snapshot = normalize(raw);
    expect(snapshot.round).toEqual({
      number: null,
      label: '',
      status: '',
      timerEndsAt: null,
      timerPausedRemainingSec: null,
    });
    expect(snapshot.featured).toEqual({ 1: null, 2: null, 3: null });
    expect(snapshot.pairings).toHaveLength(8);
  });

  it('gives a bye pairing no second player', () => {
    const raw = loadFixture(FIXTURE);
    pairingsOf(raw).push({
      id: 999,
      table: null,
      p1_id: 1,
      p2_id: null,
      p1: 'Seul',
      p2: null,
      p1_score: 2,
      p2_score: 0,
      status: 'reported',
      bye: true,
    });
    const bye = normalize(raw).pairings.find((p) => p.id === '999');
    expect(bye).toMatchObject({ table: null, bye: true, p1: { name: 'Seul', score: 2 }, p2: null });
  });

  it('adds a featured match missing from the pairings list', () => {
    const raw = loadFixture(FIXTURE);
    raw['pairings'] = [];
    const snapshot = normalize(raw);
    expect(snapshot.featured[2]).toBe('196516');
    expect(snapshot.pairings.map((p) => p.id)).toEqual(['196516']);
  });

  it('tolerates numbers sent as strings and unexpected types', () => {
    const raw = loadFixture(FIXTURE);
    raw['round'] = { round_number: '3', display_label: { nested: true }, timer_ends_at: 'soon' };
    pairingsOf(raw)[0] = { ...pairingsOf(raw)[0], p1_score: '2', table: '12A', draws: 'n/a' };
    raw['standings'] = [{ name: 'Sans rang', match_points: '6' }, 'garbage'];
    const snapshot = normalize(raw);
    expect(snapshot.round).toMatchObject({ number: 3, label: '', timerEndsAt: null });
    expect(snapshot.pairings[0]).toMatchObject({ table: '12A', draws: null, p1: { score: 2 } });
    expect(snapshot.standings).toEqual([
      { rank: 1, name: 'Sans rang', username: '', record: '', matchPoints: 6 },
    ]);
  });

  it('fills missing sections with empty values', () => {
    const snapshot = normalize({});
    expect(snapshot.tournament.name).toBe('');
    expect(snapshot.pairings).toEqual([]);
    expect(snapshot.standings).toEqual([]);
    expect(snapshot.featured).toEqual({ 1: null, 2: null, 3: null });
  });

  it.each([null, 'text', 42, [], [{}]])('rejects a response that is not an object: %j', (raw) => {
    expect(() => normalize(raw)).toThrow(expect.objectContaining({ code: 'PARSE' }));
    expect(() => normalize(raw)).toThrow(ProviderError);
  });
});
