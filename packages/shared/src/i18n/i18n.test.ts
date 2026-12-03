import { afterEach, describe, expect, it } from 'vitest';
import { gameProfileSchema, localizePreset } from '../profiles.js';
import {
  DEFAULT_TEMPLATES,
  lineTemplatesSchema,
  stationSchema,
  templatesFor,
} from '../stations.js';
import { en } from './en.js';
import { fr } from './fr.js';
import {
  detectLanguage,
  getLanguage,
  localize,
  localizedTextSchema,
  messagesFor,
  msg,
  parseLanguage,
  setLanguage,
} from './index.js';

afterEach(() => setLanguage('fr'));

/** Every key of `a`, with the arity of the functions, so that both languages can be compared. */
function shape(value: unknown, path = ''): string[] {
  if (typeof value === 'function') return [`${path}()${value.length}`];
  if (value !== null && typeof value === 'object') {
    return Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([key, child]) => shape(child, `${path}.${key}`));
  }
  return [`${path}:${typeof value}`];
}

describe('messages', () => {
  it('English has exactly the keys and function parameters of French', () => {
    expect(shape(en)).toEqual(shape(fr));
  });

  it('every English text is filled', () => {
    for (const entry of shape(en)) expect(entry).not.toMatch(/:undefined$/);
    expect(Object.values(en.fields.global).every((label) => label.trim() !== '')).toBe(true);
  });

  it('msg follows the current language, even through a reference kept earlier', () => {
    const cli = msg.cli;
    expect(cli.removed).toBe(fr.cli.removed);
    setLanguage('en');
    expect(getLanguage()).toBe('en');
    expect(cli.removed).toBe('Source removed.');
    expect(msg.fields.global['round.timer']).toBe('Round · timer');
    expect(msg.provider.timeout('getpaird', 15)).toBe(en.provider.timeout('getpaird', 15));
    expect(messagesFor('fr').cli.removed).toBe('Source supprimée.');
  });

  it('zod errors of the shared schemas use the current language', () => {
    const slots = [
      { id: 'A', target: { kind: 'featured', n: 1 } },
      { id: 'A', target: { kind: 'featured', n: 2 } },
    ];
    const parse = () =>
      stationSchema.safeParse({ id: 's', name: 'S', sourceId: 'x', slots }).error?.issues[0]
        ?.message;
    expect(parse()).toBe(fr.stations.duplicateSlot);
    setLanguage('en');
    expect(parse()).toBe(en.stations.duplicateSlot);
  });
});

describe('parseLanguage / detectLanguage', () => {
  it.each([
    ['en', 'en'],
    ['EN', 'en'],
    ['en-US', 'en'],
    ['en_GB.UTF-8', 'en'],
    ['fr_FR.UTF-8', 'fr'],
    [' fr ', 'fr'],
    ['de-DE', null],
    ['C.UTF-8', null],
    ['', null],
    [undefined, null],
  ])('%j → %j', (value, expected) => {
    expect(parseLanguage(value)).toBe(expected);
  });

  it('takes the first supported candidate, else French', () => {
    expect(detectLanguage([undefined, 'de-DE', 'en-US', 'fr-FR'])).toBe('en');
    expect(detectLanguage(['C.UTF-8', 'de'])).toBe('fr');
    expect(detectLanguage([])).toBe('fr');
  });
});

describe('localized texts', () => {
  it('accepts one text or one per language', () => {
    expect(localizedTextSchema.parse('poison')).toBe('poison');
    expect(localizedTextSchema.parse({ fr: 'points de vie', en: 'life' })).toEqual({
      fr: 'points de vie',
      en: 'life',
    });
  });

  it('rejects an empty object or an unknown language', () => {
    const empty = localizedTextSchema.safeParse({});
    expect(empty.success).toBe(false);
    expect(empty.error?.issues.some((i) => i.message === fr.language.invalidText)).toBe(true);
    expect(localizedTextSchema.safeParse({ de: 'Leben' }).success).toBe(false);
  });

  it('localize picks the language, else French, else English', () => {
    expect(localize('poison', 'en')).toBe('poison');
    expect(localize({ fr: 'points de vie', en: 'life' }, 'en')).toBe('life');
    expect(localize({ fr: 'points de vie', en: 'life' })).toBe('points de vie');
    expect(localize({ fr: 'points de vie' }, 'en')).toBe('points de vie');
    expect(localize({ en: 'life' }, 'fr')).toBe('life');
    setLanguage('en');
    expect(localize({ fr: 'points de vie', en: 'life' })).toBe('life');
  });

  it('profiles translate counter labels, names and preset values', () => {
    const profile = gameProfileSchema.parse({
      id: 'mtg',
      displayName: 'Magic',
      playerCounters: [{ key: 'life', label: { fr: 'points de vie', en: 'life' }, source: 'life' }],
      fieldPresets: {
        'p1.name': { mode: 'API', defaultValue: { fr: 'Joueur 1', en: 'Player 1' } },
        'p1.archetype': { mode: 'REQUIRED', manualValue: 'Burn' },
      },
    });
    const preset = profile.fieldPresets['p1.name'];
    if (preset === undefined) throw new Error('preset expected');
    expect(localizePreset(preset, 'fr')).toEqual({ mode: 'API', defaultValue: 'Joueur 1' });
    expect(localizePreset(preset, 'en')).toEqual({ mode: 'API', defaultValue: 'Player 1' });
    const archetype = profile.fieldPresets['p1.archetype'];
    if (archetype === undefined) throw new Error('preset expected');
    expect(localizePreset(archetype, 'en')).toEqual({ mode: 'REQUIRED', manualValue: 'Burn' });
  });
});

describe('line templates', () => {
  it('missing templates follow the language', () => {
    const templates = lineTemplatesSchema.parse({});
    expect(templatesFor(templates, 'fr')).toEqual(DEFAULT_TEMPLATES.fr);
    expect(templatesFor(templates, 'en')).toEqual(DEFAULT_TEMPLATES.en);
    setLanguage('en');
    expect(templatesFor(templates).pairing).toBe(
      'Table {table}: {p1}  {p1_score} - {p2_score}  {p2}',
    );
  });

  it('a station template is kept in every language', () => {
    const templates = lineTemplatesSchema.parse({ standing: '{rank} {name}' });
    expect(templatesFor(templates, 'en').standing).toBe('{rank} {name}');
    expect(templatesFor(templates, 'en').pairing).toBe(DEFAULT_TEMPLATES.en.pairing);
  });

  it('a saved built-in template (earlier version) follows the language again', () => {
    const templates = lineTemplatesSchema.parse({ ...DEFAULT_TEMPLATES.fr, standing: '' });
    expect(templates).toEqual({ pairing: undefined, pairingBye: undefined, standing: '' });
    expect(templatesFor(templates, 'en').pairingBye).toBe(DEFAULT_TEMPLATES.en.pairingBye);
  });
});
