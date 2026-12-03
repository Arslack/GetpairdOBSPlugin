import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import type { ProfileView } from '@texte-distant/shared';
import { Api } from '../core/api';
import { I18n } from '../core/i18n';
import { Notices } from '../core/notices';

/** Game profiles, read only in V1 (PLAN.md §15.4). */
@Component({
  selector: 'td-profiles',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ t().profiles.title }}</h1>
    <p class="hint">{{ t().profiles.readOnly }}</p>
    @for (profile of profiles(); track profile.id) {
      <section class="card">
        <h2>
          {{ profile.name }} <span class="muted">({{ profile.id }})</span>
        </h2>
        <dl class="facts">
          <dt>{{ t().profiles.games }}</dt>
          <dd>
            {{ profile.match.game.length ? profile.match.game.join(', ') : t().profiles.anyGame }}
          </dd>
          <dt>{{ t().profiles.counters }}</dt>
          <dd>
            @for (counter of profile.playerCounters; track counter.key) {
              <div>
                {{ i18n.localize(counter.label) }} <code>{{ counter.key }}</code>
              </div>
            } @empty {
              {{ t().profiles.none }}
            }
          </dd>
          <dt>{{ t().profiles.presets }}</dt>
          <dd>
            @for (preset of presets(profile); track preset.field) {
              <div>
                <code>{{ preset.field }}</code> {{ preset.text }}
              </div>
            } @empty {
              {{ t().profiles.none }}
            }
          </dd>
        </dl>
      </section>
    }
  `,
})
export class Profiles {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  private readonly api = inject(Api);
  private readonly notices = inject(Notices);
  protected readonly profiles = signal<ProfileView[]>([]);

  constructor() {
    effect(() => {
      this.i18n.language(); // names in the dock language
      void this.notices.attempt(this.api.profiles()).then((profiles) => {
        if (profiles !== undefined) this.profiles.set(profiles);
      });
    });
  }

  protected presets(profile: ProfileView): { field: string; text: string }[] {
    const t = this.t().direct;
    return Object.entries(profile.fieldPresets).map(([field, preset]) => {
      const parts: string[] = [];
      if (preset.mode !== undefined) parts.push(t.modes[preset.mode]);
      if (preset.defaultValue !== undefined)
        parts.push(`« ${this.i18n.localize(preset.defaultValue)} »`);
      if (preset.fallback !== undefined) parts.push(t.fallbacks[preset.fallback]);
      return { field, text: parts.join(', ') };
    });
  }
}
