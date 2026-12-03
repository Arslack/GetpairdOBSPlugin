import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { Router } from '@angular/router';
import {
  LANGUAGES,
  PROTOCOL_VERSION,
  parseLanguage,
  type VersionInfo,
} from '@texte-distant/shared';
import { Api } from '../core/api';
import { I18n } from '../core/i18n';
import { Live } from '../core/live';
import { Session } from '../core/session';

/** Dock language, access and version (PLAN.md §15.5); update checks come with M8. */
@Component({
  selector: 'td-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ t().settings.title }}</h1>
    <section class="card form">
      <label>
        {{ t().settings.language }}
        <select [value]="i18n.choice() ?? ''" (change)="choose($any($event.target).value)">
          <option value="">{{ t().settings.languageAuto }}</option>
          @for (language of languages; track language) {
            <option [value]="language">{{ t().languages[language] }}</option>
          }
        </select>
      </label>
    </section>
    <section class="card">
      <h2>{{ t().settings.session }}</h2>
      @if (session.token() !== null) {
        <div class="row spread">
          <span>{{ t().settings.protected }}</span>
          <button (click)="logout()">{{ t().settings.logout }}</button>
        </div>
      } @else {
        <p class="muted">{{ t().settings.open }}</p>
      }
    </section>
    <section class="card">
      <h2>{{ t().settings.about }}</h2>
      <p>{{ t().subtitle(protocolVersion) }}</p>
      @if (version(); as version) {
        <p class="muted">{{ t().settings.version(version.version, version.protocolVersion) }}</p>
      }
    </section>
  `,
})
export class Settings implements OnInit {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly live = inject(Live);
  private readonly router = inject(Router);
  protected readonly languages = LANGUAGES;
  protected readonly protocolVersion = PROTOCOL_VERSION;
  protected readonly version = signal<VersionInfo | null>(null);

  async ngOnInit(): Promise<void> {
    this.version.set(await this.api.version().catch(() => null));
  }

  protected choose(value: string): void {
    this.i18n.choose(parseLanguage(value));
  }

  protected async logout(): Promise<void> {
    await this.api.logout().catch(() => undefined);
    this.session.set(null);
    this.live.reconnect();
    void this.router.navigate(['/login']);
  }
}
