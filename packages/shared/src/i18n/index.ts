import * as z from 'zod';
import { en } from './en.js';
import { fr, type Messages } from './fr.js';

/**
 * Languages of the user-facing texts. French is the reference language and the default;
 * every text lives in `fr.ts` and `en.ts`.
 */
export const LANGUAGES = ['fr', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];
export const DEFAULT_LANGUAGE: Language = 'fr';

const MESSAGES: Record<Language, Messages> = { fr, en };

/** BCP 47 tag used to format dates and times. */
export const LOCALE_TAGS: Record<Language, string> = { fr: 'fr-FR', en: 'en-GB' };

let current: Language = DEFAULT_LANGUAGE;

/** Language used by `msg` and `localize` from now on (process-wide). */
export function setLanguage(language: Language): void {
  current = language;
}

export function getLanguage(): Language {
  return current;
}

/** Texts of a given language, independent of the current one. */
export function messagesFor(language: Language): Messages {
  return MESSAGES[language];
}

const lazyNodes = new Map<string, object>();

/**
 * Texts of the current language. Reading is lazy at every level, so a reference kept early
 * (`const t = msg.cli`) still follows a later `setLanguage()`.
 */
export const msg: Messages = lazyMessages([]) as Messages;

/** One proxy per path, so that repeated reads (`msg.cli.x`) do not allocate. */
function lazyMessages(path: readonly string[]): object {
  const cacheKey = path.join('.');
  const cached = lazyNodes.get(cacheKey);
  if (cached !== undefined) return cached;
  const proxy = new Proxy(
    {},
    {
      get(_target, key) {
        if (typeof key !== 'string') return undefined;
        let node: unknown = MESSAGES[current];
        for (const part of path) node = (node as Record<string, unknown>)[part];
        const value = (node as Record<string, unknown>)[key];
        return value !== null && typeof value === 'object' ? lazyMessages([...path, key]) : value;
      },
    },
  );
  lazyNodes.set(cacheKey, proxy);
  return proxy;
}

/**
 * Language named by a setting or a locale (`en`, `en-US`, `en_GB.UTF-8`, `FR`…);
 * `null` when it names none of the supported languages.
 */
export function parseLanguage(value: string | undefined | null): Language | null {
  const code =
    value
      ?.trim()
      .toLowerCase()
      .split(/[-_.@]/)[0] ?? '';
  return (LANGUAGES as readonly string[]).includes(code) ? (code as Language) : null;
}

/** First supported language among `candidates` (setting, then system locales), else French. */
export function detectLanguage(candidates: readonly (string | undefined | null)[]): Language {
  for (const candidate of candidates) {
    const language = parseLanguage(candidate);
    if (language !== null) return language;
  }
  return DEFAULT_LANGUAGE;
}

/** A text written once (any language) or per language: `{ "fr": "points de vie", "en": "life" }`. */
export const localizedTextSchema = z.union([
  z.string(),
  z
    .strictObject({ fr: z.string().optional(), en: z.string().optional() })
    .refine((text) => Object.values(text).some((value) => value !== undefined), {
      error: () => msg.language.invalidText,
    }),
]);
export type LocalizedText = z.output<typeof localizedTextSchema>;

/** Text in `language` (current by default), else in French, else in English. */
export function localize(text: LocalizedText, language: Language = current): string {
  if (typeof text === 'string') return text;
  return text[language] ?? text.fr ?? text.en ?? '';
}
