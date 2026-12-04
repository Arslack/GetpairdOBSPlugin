import {
  detectLanguage,
  messagesFor,
  parseLanguage,
  setLanguage,
  type Language,
} from '@texte-distant/shared';

/**
 * Chooses the language of the user-facing texts: `TEXTE_DISTANT_LANG` (`fr` or `en`), else the
 * system language (`LC_ALL`, `LC_MESSAGES`, `LANG`, then the OS locale, which covers Windows),
 * else French. Returns the language and a warning when the setting is not understood.
 */
export const LANGUAGE_VARIABLE = 'TEXTE_DISTANT_LANG';

export function chooseLanguage(
  env: NodeJS.ProcessEnv = process.env,
  systemLocale: string = Intl.DateTimeFormat().resolvedOptions().locale,
): { language: Language; warning: string | null } {
  const setting = env[LANGUAGE_VARIABLE]?.trim();
  if (setting) {
    const language = parseLanguage(setting);
    if (language !== null) return { language, warning: null };
  }
  const language = detectLanguage([env['LC_ALL'], env['LC_MESSAGES'], env['LANG'], systemLocale]);
  return { language, warning: setting ? messagesFor(language).language.invalid(setting) : null };
}

/** Applies `chooseLanguage()` to the process and prints its warning, if any. */
export function initLanguage(): void {
  const { language, warning } = chooseLanguage();
  setLanguage(language);
  if (warning !== null) console.warn(warning);
}
