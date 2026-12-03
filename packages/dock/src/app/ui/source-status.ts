import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { SourceView } from '@texte-distant/shared';
import { Api } from '../core/api';
import { Clock } from '../core/clock';
import { ageText, statusTone } from '../core/format';
import { I18n } from '../core/i18n';
import { Live } from '../core/live';
import { Notices } from '../core/notices';

/** State of a Source (live), with the « Se connecter » button when the site asks for a login. */
@Component({
  selector: 'td-source-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="row">
      <span class="dot" [class]="'tone-' + tone()"></span>
      <strong>{{ source().name }}</strong>
      <span>{{ state() ? t().status[state()!.status] : t().status.unknown }}</span>
      <span class="muted">{{ answer() }}</span>
    </div>
    @if (state()?.lastError; as error) {
      <p class="hint tone-error">{{ error.message }}</p>
    }
    @if (state()?.needsLogin) {
      <div class="banner tone-warn row spread">
        <span>{{ t().status.needsLogin }}</span>
        @if (source().canLogin) {
          <button class="primary small" (click)="login()">{{ t().status.login }}</button>
        }
      </div>
    }
  `,
})
export class SourceStatus {
  readonly source = input.required<SourceView>();
  protected readonly t = inject(I18n).t;
  private readonly api = inject(Api);
  private readonly live = inject(Live);
  private readonly clock = inject(Clock);
  private readonly notices = inject(Notices);

  /** Live state, else the one given with the Source. */
  protected readonly state = computed(
    () => this.live.sourceStates()[this.source().id] ?? this.source().state,
  );
  protected readonly tone = computed(() => statusTone(this.state()?.status));
  protected readonly answer = computed(() => {
    const age = ageText(this.t(), this.state()?.lastSuccessAt ?? null, this.clock.now());
    return age === null ? this.t().status.noAnswer : this.t().status.lastAnswer(age);
  });

  protected async login(): Promise<void> {
    const started = await this.notices.attempt(
      this.api.loginSource(this.source().id).then(() => true),
    );
    if (started) this.notices.show('info', this.t().status.loginStarted, 10_000);
  }
}
