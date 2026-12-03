import { DOCUMENT } from '@angular/common';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import {
  detectLanguage,
  localize,
  messagesFor,
  parseLanguage,
  setLanguage,
  type Language,
  type LocalizedText,
} from '@texte-distant/shared';
import { readStored, writeStored } from './storage';

const LANGUAGE_KEY = 'td.language';

/** Language of the dock: the one chosen in Settings, else the browser's, else French. */
@Injectable({ providedIn: 'root' })
export class I18n {
  private readonly document = inject(DOCUMENT);
  /** `null`: follow the browser. */
  readonly choice = signal<Language | null>(parseLanguage(readStored(LANGUAGE_KEY)));
  readonly language = computed<Language>(
    () => this.choice() ?? detectLanguage(this.document.defaultView?.navigator.languages ?? []),
  );
  /** Texts of the dock in the current language. */
  readonly t = computed(() => messagesFor(this.language()).dock);

  constructor() {
    effect(() => {
      const language = this.language();
      setLanguage(language); // `localize` and shared validation messages follow it
      this.document.documentElement.lang = language;
    });
  }

  choose(language: Language | null): void {
    this.choice.set(language);
    writeStored(LANGUAGE_KEY, language);
  }

  localize(text: LocalizedText): string {
    return localize(text, this.language());
  }
}
