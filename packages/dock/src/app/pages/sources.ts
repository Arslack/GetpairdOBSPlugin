import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AUTO_PROFILE,
  MIN_POLL_INTERVAL_MS,
  pollingSettingsSchema,
  SECRET_MASK,
  type ProfileView,
  type SourceView,
} from '@texte-distant/shared';
import { Account } from '../core/account';
import { Api, type SourceInput } from '../core/api';
import { changes, isEmpty } from '../core/changes';
import { I18n } from '../core/i18n';
import { Notices } from '../core/notices';
import { SourceList } from '../core/sources';
import { SourceStatus } from '../ui/source-status';

/** Source being created (`id: null`) or edited. */
export interface SourceDraft {
  id: string | null;
  name: string;
  enabled: boolean;
  mode: 'live' | 'replay';
  url: string;
  /** `SECRET_MASK`: keep the stored cookie. */
  cookie: string;
  replayFile: string;
  activeIntervalMs: number;
  idleIntervalMs: number;
  profileId: string;
}

/**
 * getpaird Sources (PLAN.md §15.2): URL, cookie, polling, game profile, test and login. An
 * operator only sees them, tests them and logs them in.
 */
@Component({
  selector: 'td-sources',
  imports: [FormsModule, SourceStatus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="row spread">
      <h1>{{ t().sources.title }}</h1>
      @if (admin()) {
        <button class="primary" (click)="edit(null)">{{ t().sources.add }}</button>
      }
    </div>

    @if (editing(); as draft) {
      <form class="card form" (ngSubmit)="save(draft)">
        <label>
          {{ t().sources.name }}
          <input name="name" required [(ngModel)]="draft.name" />
        </label>
        <label class="check">
          <input type="checkbox" name="enabled" [(ngModel)]="draft.enabled" />
          {{ t().sources.enabled }}
        </label>
        <label>
          {{ t().sources.mode }}
          <select name="mode" [(ngModel)]="draft.mode">
            <option value="live">{{ t().sources.modeLive }}</option>
            <option value="replay">{{ t().sources.modeReplay }}</option>
          </select>
        </label>
        @if (draft.mode === 'live') {
          <label>
            {{ t().sources.url }}
            <input name="url" type="url" required autocomplete="off" [(ngModel)]="draft.url" />
            <span class="hint">{{ t().sources.urlHint }}</span>
          </label>
          <label>
            {{ t().sources.cookie }}
            <input name="cookie" type="password" autocomplete="off" [(ngModel)]="draft.cookie" />
            @if (draft.cookie === mask) {
              <span class="hint">{{ t().sources.cookieStored }}</span>
            }
            <span class="hint">{{ t().sources.cookieHelp }}</span>
          </label>
        } @else {
          <label>
            {{ t().sources.replayFile }}
            <input name="replayFile" required [(ngModel)]="draft.replayFile" />
          </label>
        }
        <div class="row">
          <label class="grow">
            {{ t().sources.activeInterval }}
            <input
              name="active"
              type="number"
              [min]="minInterval"
              step="250"
              [(ngModel)]="draft.activeIntervalMs"
            />
          </label>
          <label class="grow">
            {{ t().sources.idleInterval }}
            <input
              name="idle"
              type="number"
              [min]="minInterval"
              step="250"
              [(ngModel)]="draft.idleIntervalMs"
            />
          </label>
        </div>
        <label>
          {{ t().sources.profile }}
          <select name="profile" [(ngModel)]="draft.profileId">
            <option [value]="auto">{{ t().sources.profileAuto }}</option>
            @for (profile of profiles(); track profile.id) {
              <option [value]="profile.id">{{ i18n.localize(profile.displayName) }}</option>
            }
          </select>
        </label>
        <div class="row spread">
          <button type="button" (click)="editing.set(null)">{{ t().common.cancel }}</button>
          <button class="primary" type="submit" [disabled]="busy()">{{ t().common.save }}</button>
        </div>
      </form>
    }

    @for (source of sources(); track source.id) {
      <section class="card">
        <td-source-status [source]="source" />
        <div class="row">
          @if (admin()) {
            <button class="small" (click)="edit(source)">{{ t().common.edit }}</button>
          }
          <button class="small" (click)="test(source)">{{ t().sources.test }}</button>
          @if (admin()) {
            @if (source.canLogin) {
              <button class="small" (click)="logout(source)">{{ t().sources.logout }}</button>
            }
            <button class="small danger" (click)="remove(source)">{{ t().common.delete }}</button>
          }
        </div>
      </section>
    } @empty {
      <p class="card muted">{{ t().sources.empty }}</p>
    }
  `,
})
export class Sources implements OnInit {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  private readonly api = inject(Api);
  private readonly notices = inject(Notices);
  protected readonly admin = inject(Account).admin;
  private readonly sourceList = inject(SourceList);
  protected readonly sources = this.sourceList.list;
  protected readonly mask = SECRET_MASK;
  protected readonly auto = AUTO_PROFILE;
  protected readonly minInterval = MIN_POLL_INTERVAL_MS;
  protected readonly profiles = signal<readonly ProfileView[]>([]);
  protected readonly editing = signal<SourceDraft | null>(null);
  /** The edited Source as the form showed it at first: only what differs from it is sent. */
  private initial: SourceDraft | null = null;
  protected readonly busy = signal(false);

  ngOnInit(): void {
    void this.sourceList.reload();
    this.api.profiles().then(
      (profiles) => this.profiles.set(profiles),
      () => undefined, // the automatic profile stays choosable
    );
  }

  protected edit(source: SourceView | null): void {
    const config = source?.config ?? {};
    const polling = source?.polling ?? pollingSettingsSchema.parse({});
    const draft: SourceDraft = {
      id: source?.id ?? null,
      name: source?.name ?? '',
      enabled: source?.enabled ?? true,
      mode: config['mode'] === 'replay' ? 'replay' : 'live',
      url: text(config['url']),
      cookie: source?.secrets['cookie'] ?? '',
      replayFile: text(config['replayFile']),
      activeIntervalMs: polling.activeIntervalMs,
      idleIntervalMs: polling.idleIntervalMs,
      profileId: source?.profileId ?? AUTO_PROFILE,
    };
    this.initial = { ...draft };
    this.editing.set(draft);
  }

  protected async save(draft: SourceDraft): Promise<void> {
    const initial = this.initial;
    let request: Promise<SourceView>;
    if (draft.id === null || initial === null) {
      request = this.api.createSource(sourceInput(draft));
    } else {
      const patch = sourcePatch(initial, draft);
      if (isEmpty(patch)) {
        this.editing.set(null);
        return;
      }
      request = this.api.updateSource(draft.id, patch);
    }
    this.busy.set(true);
    const saved = await this.notices.attempt(request);
    this.busy.set(false);
    if (saved === undefined) return;
    this.editing.set(null);
    this.notices.show('ok', this.t().common.saved);
    await this.sourceList.reload();
  }

  protected async test(source: SourceView): Promise<void> {
    const result = await this.notices.attempt(this.api.testSource(source.id));
    if (result === undefined) return;
    const t = this.t().sources;
    this.notices.show(
      result.ok ? 'ok' : 'error',
      result.ok ? t.testOk(result.message) : t.testFailed(result.message),
    );
  }

  protected async logout(source: SourceView): Promise<void> {
    if (await this.notices.run(this.api.logoutSource(source.id))) {
      this.notices.show('ok', this.t().sources.logoutDone);
    }
    await this.sourceList.reload();
  }

  protected async remove(source: SourceView): Promise<void> {
    if (!confirm(this.t().sources.deleteConfirm(source.name))) return;
    await this.notices.run(this.api.deleteSource(source.id));
    await this.sourceList.reload();
  }
}

/** A new Source, with every setting of the form. */
function sourceInput(draft: SourceDraft): SourceInput {
  return {
    name: draft.name,
    providerId: 'getpaird',
    enabled: draft.enabled,
    config: {
      mode: draft.mode,
      url: draft.url,
      cookie: draft.cookie,
      replayFile: draft.replayFile,
    },
    polling: { activeIntervalMs: draft.activeIntervalMs, idleIntervalMs: draft.idleIntervalMs },
    profileId: draft.profileId,
  };
}

/** Only the settings changed in the form (a cookie left masked is kept by the server anyway). */
export function sourcePatch(initial: SourceDraft, draft: SourceDraft): Partial<SourceInput> {
  const patch: Partial<SourceInput> = changes(initial, draft, ['name', 'enabled', 'profileId']);
  const config = changes(initial, draft, ['mode', 'url', 'cookie', 'replayFile']);
  const polling = changes(initial, draft, ['activeIntervalMs', 'idleIntervalMs']);
  if (!isEmpty(config)) patch.config = config;
  if (!isEmpty(polling)) patch.polling = polling;
  return patch;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
