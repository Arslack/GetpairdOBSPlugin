import { describe, expect, it } from 'vitest';
import {
  BUILTIN_GENERIC_PROFILE,
  counterDefault,
  gameProfileSchema,
  selectProfile,
  type GameProfile,
} from './profiles.js';

const mtg = gameProfileSchema.parse({
  id: 'mtg',
  displayName: 'Magic',
  match: { game: ['Magic: The Gathering', 'Magic', 'MTG'] },
  playerCounters: [
    {
      key: 'life',
      label: 'PV',
      source: 'life',
      default: 20,
      defaultByFormat: { Commander: 40, 'Duel Commander': 20 },
    },
  ],
});
const generic = gameProfileSchema.parse({ id: 'generic', displayName: 'Générique' });
const profiles: GameProfile[] = [generic, mtg];

describe('selectProfile', () => {
  it.each(['Magic: The Gathering', 'magic: the gathering', 'MTG', ' magic '])(
    'recognises %j as Magic',
    (game) => {
      expect(selectProfile(profiles, game).id).toBe('mtg');
    },
  );

  it('falls back to the generic profile for an unknown or empty game', () => {
    expect(selectProfile(profiles, 'Pokémon').id).toBe('generic');
    expect(selectProfile(profiles, '').id).toBe('generic');
    expect(selectProfile([mtg], 'Pokémon')).toBe(BUILTIN_GENERIC_PROFILE);
  });

  it('prefers the profile forced on the Source, when it exists', () => {
    expect(selectProfile(profiles, 'Pokémon', 'mtg').id).toBe('mtg');
    expect(selectProfile(profiles, 'MTG', 'generic').id).toBe('generic');
    expect(selectProfile(profiles, 'MTG', 'nope').id).toBe('mtg');
  });
});

describe('counterDefault', () => {
  const life = mtg.playerCounters[0];
  it.each([
    ['Duel Commander', '20'],
    ['duel commander', '20'],
    ['Commander', '40'],
    ['Modern', '20'],
    ['', '20'],
  ])('format %j → %s life', (format, expected) => {
    if (life === undefined) throw new Error('no counter');
    expect(counterDefault(life, format)).toBe(expected);
  });
});

describe('gameProfileSchema', () => {
  it('refuses a counter named like a player field, or a bad id', () => {
    const counter = { key: 'name', label: 'x', source: 'x' };
    expect(
      gameProfileSchema.safeParse({ id: 'x', displayName: 'x', playerCounters: [counter] }).success,
    ).toBe(false);
    expect(gameProfileSchema.safeParse({ id: 'Bad Id', displayName: 'x' }).success).toBe(false);
  });
});
