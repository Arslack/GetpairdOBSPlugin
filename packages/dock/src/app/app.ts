import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { detectLanguage, messagesFor, PROTOCOL_VERSION } from '@texte-distant/shared';

@Component({
  selector: 'td-root',
  imports: [RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main>
      <h1>Texte distant</h1>
      <p>{{ text.subtitle(protocolVersion) }}</p>
      <router-outlet />
    </main>
  `,
  styles: `
    main {
      padding: 1rem;
    }
  `,
})
export class App {
  private readonly document = inject(DOCUMENT);
  /** Browser language for now; a fr/en selector arrives with the dock pages (M5). */
  protected readonly language = detectLanguage(
    this.document.defaultView?.navigator.languages ?? [],
  );
  protected readonly text = messagesFor(this.language).dock;
  protected readonly protocolVersion = PROTOCOL_VERSION;

  constructor() {
    this.document.documentElement.lang = this.language;
  }
}
