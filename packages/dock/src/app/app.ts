import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import type { BrowserLoginOutcome } from '@texte-distant/shared';
import { ADMIN_PAGES } from './app.routes';
import { Account } from './core/account';
import { I18n } from './core/i18n';
import { Live } from './core/live';
import { Notices } from './core/notices';
import { SourceList } from './core/sources';
import { Updates } from './core/updates';

/** Shell of the dock: navigation, connection state and notices around the pages. */
@Component({
  selector: 'td-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!onLogin()) {
      <header class="topbar">
        <strong class="brand">{{ t().title }}</strong>
        <nav>
          <a routerLink="/direct" routerLinkActive="active">{{ t().nav.direct }}</a>
          <a routerLink="/sources" routerLinkActive="active">{{ t().nav.sources }}</a>
          @if (account.admin()) {
            <a routerLink="/stations" routerLinkActive="active">{{ t().nav.stations }}</a>
          }
          <a routerLink="/profiles" routerLinkActive="active">{{ t().nav.profiles }}</a>
          @if (account.admin()) {
            <a routerLink="/users" routerLinkActive="active">{{ t().nav.users }}</a>
          }
          <a routerLink="/settings" routerLinkActive="active">{{ t().nav.settings }}</a>
        </nav>
        <span
          class="dot"
          [class.tone-ok]="live.connected()"
          [class.tone-error]="!live.connected()"
          [title]="live.connected() ? t().connection.online : t().connection.offline"
        ></span>
      </header>
      @if (live.failure(); as failure) {
        <p class="banner tone-error">{{ failure.message }}</p>
      } @else if (!live.connected()) {
        <p class="banner tone-warn">{{ t().connection.offline }}</p>
      }
      @if (updates.offered(); as release) {
        <div class="banner tone-info row spread update">
          <span>{{ t().update.available(release.version) }}</span>
          <span class="row">
            <a [href]="release.url" target="_blank" rel="noopener">{{ t().update.download }}</a>
            <button (click)="updates.ignore(release.version)">{{ t().update.ignore }}</button>
          </span>
        </div>
      }
    }
    <main>
      <router-outlet />
    </main>
    <div class="notices" aria-live="polite">
      @for (notice of notices.list(); track notice.id) {
        <button class="notice" [class]="'tone-' + notice.kind" (click)="notices.dismiss(notice.id)">
          {{ notice.text }}
        </button>
      }
    </div>
  `,
})
export class App {
  protected readonly t = inject(I18n).t;
  protected readonly live = inject(Live);
  protected readonly notices = inject(Notices);
  protected readonly updates = inject(Updates);
  protected readonly account = inject(Account);
  private readonly router = inject(Router);
  private readonly sources = inject(SourceList);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: '' },
  );
  protected readonly onLogin = computed(() => this.url().startsWith('/login'));

  constructor() {
    this.live.start();
    // Role taken away by another administrator: its pages close at once.
    effect(() => {
      const url = this.url();
      if (this.account.info() === null || this.account.admin()) return;
      if (ADMIN_PAGES.some((page) => url === page || url.startsWith(`${page}/`))) {
        void this.router.navigate(['/direct']);
      }
    });
    // Result of a « Se connecter » window, whichever page is open.
    this.live.logins
      .pipe(takeUntilDestroyed())
      .subscribe(({ sourceId, result }) => void this.announceLogin(sourceId, result));
  }

  private async announceLogin(sourceId: string, result: BrowserLoginOutcome): Promise<void> {
    if (!this.sources.list().some((s) => s.id === sourceId)) await this.sources.reload();
    const name = this.sources.name(sourceId);
    const t = this.t().status;
    if (result.ok) this.notices.show('ok', t.loginOk(name));
    else this.notices.show('error', t.loginFailed(name, result.message));
  }
}
