import {
  DEFAULT_FIELD_CONFIG,
  gameProfileSchema,
  setLanguage,
  stationSchema,
  type FieldConfig,
  type FieldValue,
} from '@texte-distant/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { effectiveConfig, resolveField, type ResolveInput } from './resolve.js';

const NOW = '2026-10-30T14:00:00.000Z';
const EARLIER = '2026-10-30T13:00:00.000Z';
const lastApi: FieldValue = { text: 'Alice', origin: 'api', updatedAt: EARLIER };

function resolve(config: Partial<FieldConfig>, input: Partial<ResolveInput> = {}) {
  return resolveField({
    config: { ...DEFAULT_FIELD_CONFIG, defaultValue: 'Défaut', ...config },
    apiAvailable: true,
    apiValue: 'Bob',
    last: lastApi,
    locked: false,
    now: NOW,
    ...input,
  });
}

/** API situations: [label, apiAvailable, apiValue]. */
const API_OK = ['OK with value', true, 'Bob'] as const;
const API_SITUATIONS = [
  API_OK,
  ['OK without value', true, null],
  ['OK with blanks', true, '   '],
  ['down (DOWN, no snapshot)', false, 'Bob'],
] as const;

describe('resolveField — modes × API situations', () => {
  // Expected [text, origin] for KEEP_LAST with a previous API value; the manual value is set
  // except for the first API row.
  const expected: Record<string, readonly (readonly [string, string])[]> = {
    'API without manual value': [
      ['Bob', 'api'],
      ['Alice', 'last_known'],
      ['Alice', 'last_known'],
      ['Alice', 'last_known'],
    ],
    'API with a manual value': Array(4).fill(['Manuel', 'manual']),
    FORCED: Array(4).fill(['Manuel', 'manual']),
    DEFAULT: Array(4).fill(['Défaut', 'default']),
    REQUIRED: [
      ['Bob', 'api'],
      ['Manuel', 'manual'],
      ['Manuel', 'manual'],
      ['Manuel', 'manual'],
    ],
  };
  for (const [label, results] of Object.entries(expected)) {
    const mode = label.split(' ')[0] as FieldConfig['mode'];
    const manualValue = label === 'API without manual value' ? '' : 'Manuel';
    API_SITUATIONS.forEach(([situation, apiAvailable, apiValue], i) => {
      it(`${label}, API ${situation}`, () => {
        const { value } = resolve({ mode, manualValue }, { apiAvailable, apiValue });
        expect([value.text, value.origin]).toEqual(results[i]);
      });
    });
  }

  it('treats "0" as a valid value', () => {
    expect(resolve({}, { apiValue: '0' }).value).toMatchObject({ text: '0', origin: 'api' });
  });
});

describe('resolveField — fallbacks', () => {
  const down = { apiAvailable: false };

  it('KEEP_LAST keeps the last API value with its date', () => {
    expect(resolve({ fallback: 'KEEP_LAST' }, down).value).toEqual({
      text: 'Alice',
      origin: 'last_known',
      updatedAt: EARLIER,
    });
  });

  it('KEEP_LAST without a last value shows the default, else nothing', () => {
    expect(resolve({ fallback: 'KEEP_LAST' }, { ...down, last: null }).value).toMatchObject({
      text: 'Défaut',
      origin: 'default',
    });
    expect(
      resolve({ fallback: 'KEEP_LAST', defaultValue: '' }, { ...down, last: null }).value,
    ).toMatchObject({ text: '', origin: 'empty' });
  });

  it('KEEP_LAST never keeps a default or manual value as if it came from the site', () => {
    const last: FieldValue = { text: 'Ancien défaut', origin: 'default', updatedAt: EARLIER };
    expect(resolve({ fallback: 'KEEP_LAST' }, { ...down, last }).value.text).toBe('Défaut');
  });

  it('DEFAULT and EMPTY ignore the last value', () => {
    expect(resolve({ fallback: 'DEFAULT' }, down).value).toMatchObject({
      text: 'Défaut',
      origin: 'default',
    });
    expect(resolve({ fallback: 'EMPTY' }, down).value).toMatchObject({ text: '', origin: 'empty' });
  });
});

describe('resolveField — REQUIRED prompts', () => {
  it('asks only when the site answers without value and nothing was typed', () => {
    const required = { mode: 'REQUIRED', manualValue: '' } as const;
    expect(resolve(required, { apiValue: '' }).needsInput).toBe(true);
    expect(resolve(required, { apiValue: 'Burn' }).needsInput).toBe(false);
    expect(resolve({ mode: 'REQUIRED', manualValue: 'Manuel' }, { apiValue: '' }).needsInput).toBe(
      false,
    );
    expect(resolve(required, { apiValue: '', apiAvailable: false }).needsInput).toBe(false);
    expect(resolve({ mode: 'API', manualValue: '' }, { apiValue: '' }).needsInput).toBe(false);
  });

  it('shows the answer typed for the match before the configured manual value', () => {
    const { value, needsInput } = resolve({ mode: 'REQUIRED' }, { apiValue: '', answer: 'Burn' });
    expect(value).toMatchObject({ text: 'Burn', origin: 'manual' });
    expect(needsInput).toBe(false);
    expect(resolve({ mode: 'REQUIRED' }, { apiValue: 'Mono-Red', answer: 'Burn' }).value.text).toBe(
      'Mono-Red',
    );
    expect(resolve({ mode: 'API' }, { apiAvailable: false, answer: 'Burn' }).value.text).toBe(
      'Alice',
    );
  });
});

describe('resolveField — locked slot', () => {
  it.each([
    ['API', true, 'Bob'],
    ['DEFAULT', true, 'Bob'],
    ['API', false, null],
  ] as const)(
    'keeps the displayed value (mode %s, API available %s)',
    (mode, apiAvailable, apiValue) => {
      const { value } = resolve({ mode }, { locked: true, apiAvailable, apiValue });
      expect(value).toEqual({ text: 'Alice', origin: 'locked', updatedAt: EARLIER });
    },
  );

  it.each(['FORCED', 'API'] as const)(
    'still shows a manual value (mode %s, typo fixed on air)',
    (mode) => {
      const { value } = resolve({ mode, manualValue: 'Alicia' }, { locked: true });
      expect(value).toMatchObject({ text: 'Alicia', origin: 'manual' });
    },
  );

  it('shows the site value again once the manual value is emptied', () => {
    const last: FieldValue = { text: 'Alicia', origin: 'manual', updatedAt: EARLIER };
    expect(resolve({ manualValue: '  ' }, { last }).value).toMatchObject({
      text: 'Bob',
      origin: 'api',
    });
  });

  it('resolves normally when nothing was displayed yet', () => {
    expect(resolve({}, { locked: true, last: null }).value.origin).toBe('api');
  });
});

describe('resolveField — dates', () => {
  it('keeps the date while the text and origin do not change', () => {
    const last: FieldValue = { text: 'Bob', origin: 'api', updatedAt: EARLIER };
    expect(resolve({}, { last }).value.updatedAt).toBe(EARLIER);
    expect(resolve({}, { apiValue: 'Carl', last }).value.updatedAt).toBe(NOW);
    expect(resolve({ mode: 'FORCED' }, { last }).value.updatedAt).toBe(NOW);
  });
});

describe('effectiveConfig — inheritance', () => {
  const profile = gameProfileSchema.parse({
    id: 'mtg',
    displayName: 'Magic',
    playerCounters: [
      { key: 'life', label: 'PV', source: 'life', default: 20, defaultByFormat: { Commander: 40 } },
    ],
    fieldPresets: {
      'p1.name': { mode: 'API', defaultValue: 'Joueur 1', fallback: 'KEEP_LAST' },
      'round.timer': { fallback: 'EMPTY' },
    },
  });
  const station = (fields: object) =>
    stationSchema.parse({ id: 'st', name: 'S', sourceId: 's', fields });

  it('starts from the built-in defaults', () => {
    expect(effectiveConfig('tournament.name', profile, station({}), '')).toEqual(
      DEFAULT_FIELD_CONFIG,
    );
  });

  it('applies the profile preset, then the station, then the slot', () => {
    const id = 'slot.A.p1.name';
    expect(effectiveConfig(id, profile, station({}), '').defaultValue).toBe('Joueur 1');
    const stationLevel = station({ 'p1.name': { defaultValue: 'Joueur gauche' } });
    expect(effectiveConfig(id, profile, stationLevel, '').defaultValue).toBe('Joueur gauche');
    const slotLevel = station({
      'p1.name': { defaultValue: 'Joueur gauche', fallback: 'EMPTY' },
      'slot.A.p1.name': { mode: 'REQUIRED' },
    });
    expect(effectiveConfig(id, profile, slotLevel, '')).toEqual({
      mode: 'REQUIRED',
      manualValue: '',
      defaultValue: 'Joueur gauche',
      fallback: 'EMPTY',
    });
    // Another slot only gets the station level.
    expect(effectiveConfig('slot.B.p1.name', profile, slotLevel, '').mode).toBe('API');
  });

  it('takes the default of a counter from the tournament format', () => {
    expect(effectiveConfig('slot.A.p2.life', profile, station({}), 'Commander').defaultValue).toBe(
      '40',
    );
    expect(effectiveConfig('slot.A.p2.life', profile, station({}), 'Modern').defaultValue).toBe(
      '20',
    );
  });

  it('shows a value typed in the dock as FORCED, over the settings it leaves untouched', () => {
    const typed = station({ 'slot.A.p1.name': { mode: 'REQUIRED', override: 'Denis M.' } });
    expect(effectiveConfig('slot.A.p1.name', profile, typed, '')).toMatchObject({
      mode: 'FORCED',
      manualValue: 'Denis M.',
      defaultValue: 'Joueur 1',
    });
    // Only on the exact field: a station-wide override is not a typed value.
    const wide = station({ 'p1.name': { override: 'x' } });
    expect(effectiveConfig('slot.A.p1.name', profile, wide, '').mode).toBe('API');
  });

  it('applies presets and station settings of global fields', () => {
    const config = effectiveConfig(
      'round.timer',
      profile,
      station({ 'round.timer': { mode: 'FORCED' } }),
      '',
    );
    expect(config).toMatchObject({ mode: 'FORCED', fallback: 'EMPTY' });
  });
});

describe('effectiveConfig — language', () => {
  afterEach(() => setLanguage('fr'));

  it('takes the translated values of the profile presets', () => {
    const profile = gameProfileSchema.parse({
      id: 'mtg',
      displayName: 'Magic',
      fieldPresets: { 'p1.name': { defaultValue: { fr: 'Joueur 1', en: 'Player 1' } } },
    });
    const station = stationSchema.parse({ id: 'st', name: 'S', sourceId: 's' });
    expect(effectiveConfig('slot.A.p1.name', profile, station, '').defaultValue).toBe('Joueur 1');
    setLanguage('en');
    expect(effectiveConfig('slot.A.p1.name', profile, station, '').defaultValue).toBe('Player 1');
  });
});
