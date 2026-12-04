import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  LANGUAGES,
  PROTOCOL_VERSION,
  parseLanguage,
  type ServerSettingsView,
} from '@texte-distant/shared';
import { Api } from '../core/api';
import { I18n } from '../core/i18n';
import { Live } from '../core/live';
import { Notices } from '../core/notices';
import { Session } from '../core/session';
import { Updates } from '../core/updates';

/**
 * Dock language, access, port of the server (written in `server.env`, applied at the next start)
 * and version (PLAN.md §15.5); a newer release shows as a banner (`Updates`).
 */
@Component({
  selector: 'td-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ t().settings.title }}</h1>
    <section class="card form">
      <label>
        {{ t().settings.language }}
        <select (change)="choose($any($event.target).value)">
          <option value="" [selected]="i18n.choice() === null">
            {{ t().settings.languageAuto }}
          </option>
          @for (language of languages; track language) {
            <option [value]="language" [selected]="language === i18n.choice()">
              {{ t().languages[language] }}
            </option>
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
    @if (server(); as server) {
      <section class="card form">
        <h2>{{ t().settings.server }}</h2>
        <p>{{ t().settings.portRunning(server.port) }}</p>
        <form class="row" (submit)="savePort($event, portInput.valueAsNumber)">
          <label class="grow">
            {{ t().settings.port }}
            <input
              #portInput
              name="port"
              type="number"
              min="1"
              max="65535"
              step="1"
              required
              [value]="server.savedPort ?? server.port"
            />
          </label>
          <button type="submit">{{ t().common.save }}</button>
        </form>
        @if (server.portFromEnvironment) {
          <p class="hint">{{ t().settings.portFromEnvironment }}</p>
        } @else if (server.savedPort !== null && server.savedPort !== server.port) {
          <p class="hint">{{ t().settings.portSaved(server.savedPort) }}</p>
        }
        <p class="muted">{{ t().settings.settingsFile(server.file) }}</p>
      </section>
    }
    <section class="card">
      <h2>{{ t().settings.about }}</h2>
      <p>{{ t().subtitle(protocolVersion) }}</p>
      @if (version(); as version) {
        <p class="muted">{{ t().settings.version(version.version, version.protocolVersion) }}</p>
      }
    </section>
  `,
})
export class Settings {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly live = inject(Live);
  protected readonly languages = LANGUAGES;
  protected readonly protocolVersion = PROTOCOL_VERSION;
  protected readonly version = inject(Updates).info;
  private readonly notices = inject(Notices);
  protected readonly server = signal<ServerSettingsView | null>(null);

  constructor() {
    void this.notices.attempt(this.api.serverSettings()).then((view) => {
      if (view) this.server.set(view);
    });
  }

  protected async savePort(event: Event, port: number): Promise<void> {
    event.preventDefault();
    const view = await this.notices.attempt(this.api.setServerPort(port));
    if (view) {
      this.server.set(view);
      this.notices.show('ok', this.t().common.saved);
    }
  }

  protected choose(value: string): void {
    this.i18n.choose(parseLanguage(value));
  }

  protected async logout(): Promise<void> {
    await this.api.logout().catch(() => undefined);
    this.session.expire();
    this.live.reconnect();
  }
}
