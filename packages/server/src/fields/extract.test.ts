import {
  setLanguage,
  stationSchema,
  templatesFor,
  type GameProfile,
  type Pairing,
  type Slot,
  type TournamentSnapshot,
} from '@texte-distant/shared';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { loadProfiles } from '../profiles/loader.js';
import { normalizeGetpaird } from '../providers/getpaird/normalize.js';
import { loadFixture } from '../providers/getpaird/test-helpers.js';
import { buildCatalog, isStationField, parseFieldId } from './catalog.js';
import { extractValue, findSlotPairing, rawValue, renderTemplate } from './extract.js';

const NOW = new Date('2026-10-30T14:00:00Z');
let snapshot: TournamentSnapshot;
let mtg: GameProfile;
let generic: GameProfile;

beforeAll(async () => {
  snapshot = normalizeGetpaird(loadFixture('round-active-life.json'), NOW);
  const profiles = await loadProfiles();
  const byId = (id: string) => {
    const profile = profiles.find((p) => p.id === id);
    if (profile === undefined) throw new Error(`no ${id} profile`);
    return profile;
  };
  mtg = byId('mtg');
  generic = byId('generic');
});

const slot = (target: Slot['target'], id = 'A'): Slot => ({
  id,
  label: '',
  target,
  onNewRound: 'keep',
  locked: false,
});

const station = (fields: Record<string, object> = {}) =>
  stationSchema.parse({
    id: 'st',
    name: 'Stream',
    sourceId: 's',
    slots: [slot({ kind: 'featured', n: 2 })],
    fields,
  });

function table(snap: TournamentSnapshot, number: string): Pairing {
  const pairing = snap.pairings.find((p) => p.table === number);
  if (pairing === undefined) throw new Error(`no table ${number}`);
  return pairing;
}

/** Value of `fieldId` with slot A following `target`. */
function value(
  fieldId: string,
  target: Slot['target'] = { kind: 'featured', n: 2 },
  snap: TournamentSnapshot = snapshot,
  templates = templatesFor(station().templates),
): string | null {
  const pairing = findSlotPairing(slot(target), snap);
  return extractValue(fieldId, {
    snapshot: snap,
    pairings: new Map([['A', pairing]]),
    profile: mtg,
    templates,
    now: NOW,
  });
}

describe('findSlotPairing', () => {
  it('follows a featured slot, or nothing when it is empty', () => {
    expect(findSlotPairing(slot({ kind: 'featured', n: 2 }), snapshot)?.table).toBe('257');
    expect(findSlotPairing(slot({ kind: 'featured', n: 1 }), snapshot)).toBeNull();
  });

  it('follows a table number, or nothing when the round has no such table', () => {
    expect(findSlotPairing(slot({ kind: 'table', table: '256' }), snapshot)?.p1.name).toBe(
      'chloelefevre',
    );
    expect(findSlotPairing(slot({ kind: 'table', table: '999' }), snapshot)).toBeNull();
  });
});

describe('extractValue — global fields', () => {
  it.each([
    ['tournament.name', 'Tournoi test DC - #1'],
    ['tournament.game', 'Magic: The Gathering'],
    ['tournament.format', 'Duel Commander'],
    ['tournament.status', 'in_progress'],
    ['round.number', '2'],
    ['round.label', 'Round 2'],
    ['round.status', 'active'],
    ['round.timer', '07:48'],
  ])('%s → %j', (fieldId, expected) => {
    expect(value(fieldId)).toBe(expected);
  });

  it('shows a paused timer, and nothing without an end time', () => {
    const round = (patch: Partial<TournamentSnapshot['round']>) => ({
      ...snapshot,
      round: { ...snapshot.round, ...patch },
    });
    expect(value('round.timer', undefined, round({ timerPausedRemainingSec: 754 }))).toBe('12:34');
    expect(value('round.timer', undefined, round({ timerEndsAt: null }))).toBe('');
    expect(value('round.number', undefined, round({ number: null }))).toBeNull();
  });
});

describe('extractValue — slot fields', () => {
  it.each([
    ['slot.A.table', '257'],
    ['slot.A.score', '0 - 0'],
    ['slot.A.draws', '0'],
    ['slot.A.status', 'pending'],
    ['slot.A.bye', ''],
    ['slot.A.p1.name', 'Denis Moreau'],
    ['slot.A.p2.name', "Fl4m'E"],
    ['slot.A.p1.score', '0'],
    ['slot.A.p1.record', '1-0'],
    ['slot.A.p1.archetype', ''],
    ['slot.A.p1.life', '20'],
    ['slot.A.p2.life', '14'],
    ['slot.A.p2.poison', '0'],
  ])('%s → %j', (fieldId, expected) => {
    expect(value(fieldId)).toBe(expected);
  });

  it('reads the score of a reported match', () => {
    expect(value('slot.A.score', { kind: 'table', table: '256' })).toBe('1 - 2');
  });

  it('treats a counter the site does not track as missing', () => {
    expect(value('slot.A.p1.life', { kind: 'table', table: '255' })).toBeNull();
  });

  it('has no value for a slot without match, nor for an unknown field', () => {
    expect(value('slot.A.p1.name', { kind: 'featured', n: 1 })).toBeNull();
    expect(value('slot.B.p1.name')).toBeNull();
    expect(value('slot.A.p1.nope')).toBeNull();
    expect(value('nope')).toBeNull();
  });

  it('handles a bye: no opponent, "BYE" flag', () => {
    const bye: Pairing = {
      id: 'bye',
      table: '300',
      status: 'reported',
      bye: true,
      draws: null,
      p1: { ...table(snapshot, '255').p1, name: 'Zoé', score: 2 },
      p2: null,
    };
    const snap = { ...snapshot, pairings: [bye] };
    const target = { kind: 'table', table: '300' } as const;
    expect(value('slot.A.bye', target, snap)).toBe('BYE');
    expect(value('slot.A.p2.name', target, snap)).toBeNull();
    expect(value('slot.A.score', target, snap)).toBe('2 - 0');
    expect(value('list.pairings', target, snap)).toBe('Table 300 : Zoé (BYE)');
  });
});

describe('extractValue — lists and raw values', () => {
  it('renders the pairings and standings with the default line templates', () => {
    const pairings = value('list.pairings')?.split('\n') ?? [];
    expect(pairings).toHaveLength(8);
    expect(pairings[0]).toBe('Table 255 : alicedupont  0 - 0  bruno.martin@example.com');
    expect(pairings[1]).toBe('Table 256 : chloelefevre  1 - 2  Hélène Gérard');
    const standings = value('list.standings')?.split('\n') ?? [];
    expect(standings[0]).toBe('1. gamer42#abcdef  1-0  (3 pts)');
  });

  it('uses the station templates, counters included', () => {
    const templates = {
      pairing: '{table}: {p1} ({p1_life}) / {p2} ({p2_life}) {oops}',
      pairingBye: '',
      standing: '#{rank} {name}',
    };
    const lines = value('list.pairings', undefined, snapshot, templates)?.split('\n') ?? [];
    expect(lines[2]).toBe("257: Denis Moreau (20) / Fl4m'E (14) {oops}");
    expect(lines[0]).toBe('255: alicedupont () / bruno.martin@example.com () {oops}');
    expect(value('list.standings', undefined, snapshot, templates)?.split('\n')[1]).toBe(
      "#2 Fl4m'E",
    );
  });

  it('gives an empty text for an empty list', () => {
    expect(value('list.pairings', undefined, { ...snapshot, pairings: [] })).toBe('');
  });

  it('reads simple values of the raw response by path', () => {
    expect(value('raw:round.timer_minutes')).toBe('50');
    expect(value('raw:pairings.0.table')).toBe('255');
    expect(value('raw:round')).toBeNull();
    expect(value('raw:round.nope.deeper')).toBeNull();
    expect(rawValue({ a: [true] }, 'a.0')).toBe('true');
    expect(rawValue({ a: null }, 'a')).toBeNull();
  });

  it('leaves unknown placeholders as they are', () => {
    expect(renderTemplate('{a} {b} {a}', { a: '1' })).toBe('1 {b} 1');
  });
});

describe('catalog', () => {
  it('lists global fields, slot fields and the counters of the profile', () => {
    const ids = buildCatalog(mtg, station()).map((f) => f.id);
    expect(ids).toContain('tournament.name');
    expect(ids).toContain('slot.A.p2.archetype');
    expect(ids).toContain('slot.A.p1.life');
    expect(ids).toContain('slot.A.p2.poison');
    expect(buildCatalog(generic, station()).map((f) => f.id)).not.toContain('slot.A.p1.life');
    expect(buildCatalog(mtg, station()).find((f) => f.id === 'slot.A.p1.life')?.label).toBe(
      'Slot A · joueur 1 · points de vie',
    );
  });

  it('adds the raw fields configured on the station', () => {
    const withRaw = station({ 'raw:round.timer_minutes': {} });
    expect(buildCatalog(mtg, withRaw).at(-1)).toEqual({
      id: 'raw:round.timer_minutes',
      label: 'JSON · round.timer_minutes',
      slotId: null,
    });
    expect(isStationField(mtg, station(), 'raw:anything')).toBe(true);
    expect(isStationField(mtg, station(), 'slot.B.p1.name')).toBe(false);
  });

  it.each([
    ['round.timer', { kind: 'global', id: 'round.timer' }],
    ['raw:a.b', { kind: 'raw', path: 'a.b' }],
    ['slot.A.table', { kind: 'match', slotId: 'A', rest: 'table', field: 'table' }],
    ['slot.A.p2.life', { kind: 'player', slotId: 'A', rest: 'p2.life', side: 'p2', field: 'life' }],
    ['raw:', null],
    ['slot.A.p3.name', null],
    ['slot..table', null],
    ['nope', null],
  ])('parses %j', (id, expected) => {
    expect(parseFieldId(id)).toEqual(expected);
  });
});

describe('English', () => {
  afterEach(() => setLanguage('fr'));

  it('labels the catalogue in the current language, profile counters included', () => {
    setLanguage('en');
    const labels = new Map(buildCatalog(mtg, station()).map((f) => [f.id, f.label]));
    expect(labels.get('round.timer')).toBe('Round · timer');
    expect(labels.get('slot.A.p2.username')).toBe('Slot A · player 2 · username');
    expect(labels.get('slot.A.p1.life')).toBe('Slot A · player 1 · life');
    setLanguage('fr');
    const french = new Map(buildCatalog(mtg, station()).map((f) => [f.id, f.label]));
    expect(french.get('slot.A.p1.life')).toBe('Slot A · joueur 1 · points de vie');
  });

  it('renders the lists with the English default templates', () => {
    setLanguage('en');
    const first = value('list.pairings', undefined, snapshot, templatesFor(station().templates));
    expect(first?.split('\n')[0]).toMatch(/^Table \S+: /);
  });
});
