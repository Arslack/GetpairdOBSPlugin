import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import {
  FALLBACKS,
  FIELD_MODES,
  type FieldConfigChange,
  type FieldDetail,
  type Station,
} from '@texte-distant/shared';
import { Api } from '../../core/api';
import { I18n } from '../../core/i18n';
import { Live } from '../../core/live';
import { Notices } from '../../core/notices';

/**
 * Fields of a station (PLAN.md §15.1): site value, settings and displayed value. Editing the
 * displayed value types it in (shown until ↺); the other columns change the field settings.
 */
@Component({
  selector: 'td-field-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      class="small settings-toggle"
      [class.on]="showSettings()"
      (click)="showSettings.set(!showSettings())"
    >
      {{ t().direct.settings }}
    </button>
    <table class="fields" [class.with-settings]="showSettings()">
      <thead>
        <tr>
          <th>{{ t().direct.columns.field }}</th>
          <th>{{ t().direct.columns.api }}</th>
          <th>{{ t().direct.columns.mode }}</th>
          <th>{{ t().direct.columns.manual }}</th>
          <th>{{ t().direct.columns.default }}</th>
          <th>{{ t().direct.columns.fallback }}</th>
          <th>{{ t().direct.columns.shown }}</th>
        </tr>
      </thead>
      <tbody>
        @for (field of fields(); track field.id) {
          @let value = live.values()[field.id] ?? field.value;
          <tr>
            <td class="name" [title]="field.id">{{ field.label }}</td>
            <td [attr.data-label]="t().direct.columns.api" class="api setting">
              <div>{{ apiValue(field) ?? t().common.none }}</div>
            </td>
            <td class="setting" [attr.data-label]="t().direct.columns.mode">
              <select (change)="patch(field, { mode: $any($event.target).value })">
                @for (mode of modes; track mode) {
                  <option [value]="mode" [selected]="mode === field.config.mode">
                    {{ t().direct.modes[mode] }}
                  </option>
                }
              </select>
            </td>
            <td class="setting" [attr.data-label]="t().direct.columns.manual">
              <input
                [value]="field.config.manualValue"
                (change)="patch(field, { manualValue: orInherited($any($event.target).value) })"
              />
            </td>
            <td class="setting" [attr.data-label]="t().direct.columns.default">
              <input
                [value]="field.config.defaultValue"
                (change)="patch(field, { defaultValue: orInherited($any($event.target).value) })"
              />
            </td>
            <td class="setting" [attr.data-label]="t().direct.columns.fallback">
              <select (change)="patch(field, { fallback: $any($event.target).value })">
                @for (fallback of fallbacks; track fallback) {
                  <option [value]="fallback" [selected]="fallback === field.config.fallback">
                    {{ t().direct.fallbacks[fallback] }}
                  </option>
                }
              </select>
            </td>
            <td class="shown" [attr.data-label]="t().direct.columns.shown">
              <div class="row">
                @if (field.id.startsWith('list.')) {
                  <textarea
                    class="grow"
                    rows="3"
                    [value]="value?.text ?? ''"
                    [title]="t().direct.shownHint"
                    (change)="setValue(field, $any($event.target).value)"
                  ></textarea>
                } @else {
                  <input
                    class="grow"
                    [value]="value?.text ?? ''"
                    [title]="t().direct.shownHint"
                    (change)="setValue(field, $any($event.target).value)"
                  />
                }
                @if (value) {
                  <span class="origin" [class]="'origin-' + value.origin">{{
                    t().direct.origins[value.origin]
                  }}</span>
                }
                @if (station().fields[field.id]?.override !== undefined) {
                  <button class="small" [title]="t().direct.reset" (click)="reset(field)">↺</button>
                }
              </div>
            </td>
          </tr>
        }
      </tbody>
    </table>
  `,
})
export class FieldTable {
  readonly station = input.required<Station>();
  readonly fields = input.required<readonly FieldDetail[]>();
  protected readonly t = inject(I18n).t;
  protected readonly live = inject(Live);
  private readonly api = inject(Api);
  private readonly notices = inject(Notices);
  protected readonly modes = FIELD_MODES;
  protected readonly fallbacks = FALLBACKS;
  /** Narrow docks show the settings columns on demand. */
  protected readonly showSettings = signal(false);

  /** Live site value, else the one given with the catalogue. */
  protected apiValue(field: FieldDetail): string | null {
    const values = this.live.apiValues();
    return field.id in values ? (values[field.id] ?? null) : field.apiValue;
  }

  /** An emptied text gives the setting back to the level above (slot-less field, profile). */
  protected orInherited(text: string): string | null {
    return text === '' ? null : text;
  }

  /** Changes one setting of this very field (the server keeps the others). */
  protected patch(field: FieldDetail, change: FieldConfigChange): void {
    void this.notices.attempt(this.api.patchField(this.station().id, field.id, change));
  }

  protected setValue(field: FieldDetail, text: string): void {
    void this.notices.attempt(this.api.setValue(this.station().id, field.id, text));
  }

  protected reset(field: FieldDetail): void {
    void this.notices.attempt(this.api.resetValue(this.station().id, field.id));
  }
}
