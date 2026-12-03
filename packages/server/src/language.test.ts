import { en, fr } from '@texte-distant/shared';
import { describe, expect, it } from 'vitest';
import { chooseLanguage } from './language.js';

describe('chooseLanguage', () => {
  it('uses TEXTE_DISTANT_LANG first', () => {
    expect(chooseLanguage({ TEXTE_DISTANT_LANG: 'en', LANG: 'fr_FR.UTF-8' }, 'fr-FR')).toEqual({
      language: 'en',
      warning: null,
    });
    expect(chooseLanguage({ TEXTE_DISTANT_LANG: 'FR' }, 'en-US').language).toBe('fr');
  });

  it('then the system language: LC_ALL, LC_MESSAGES, LANG, OS locale', () => {
    expect(chooseLanguage({ LC_ALL: 'en_US.UTF-8', LANG: 'fr_FR.UTF-8' }, 'fr-FR').language).toBe(
      'en',
    );
    expect(chooseLanguage({ LANG: 'en_GB.UTF-8' }, 'fr-FR').language).toBe('en');
    expect(chooseLanguage({}, 'en-US').language).toBe('en'); // Windows: no LANG
    expect(chooseLanguage({ LANG: 'C.UTF-8' }, 'fr-FR').language).toBe('fr');
  });

  it('falls back to French for other languages', () => {
    expect(chooseLanguage({ LANG: 'de_DE.UTF-8' }, 'de-DE').language).toBe('fr');
  });

  it('warns, in the chosen language, about a setting it does not understand', () => {
    expect(chooseLanguage({ TEXTE_DISTANT_LANG: 'de' }, 'en-US')).toEqual({
      language: 'en',
      warning: en.language.invalid('de'),
    });
    expect(chooseLanguage({ TEXTE_DISTANT_LANG: 'de' }, 'fr-FR').warning).toBe(
      fr.language.invalid('de'),
    );
  });
});
