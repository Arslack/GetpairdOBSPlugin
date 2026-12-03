import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { FieldDetail, Station, StationPrompt, TableInfo } from '@texte-distant/shared';
import { Api } from '../../core/api';
import { parseTargetKey, targetChoices, targetKey } from '../../core/format';
import { I18n } from '../../core/i18n';
import { Notices } from '../../core/notices';

/** Question of the server (PLAN.md §12): a required value, or the table to follow. */
@Component({
  selector: 'td-prompt-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog open class="prompt" aria-modal="true">
      <form #form class="form" (submit)="$event.preventDefault(); submit(form)">
        @switch (prompt().kind) {
          @case ('requiredField') {
            <h2>{{ t().prompts.requiredTitle }}</h2>
            <p>{{ t().prompts.requiredText(fieldLabel()) }}</p>
            <input name="answer" required />
          }
          @case ('newRound') {
            <h2>{{ t().prompts.newRoundTitle }}</h2>
            <p>{{ t().prompts.newRoundText(slotLabel()) }}</p>
            <select name="answer">
              @for (choice of choices(); track choice.key) {
                <option [value]="choice.key" [selected]="choice.key === currentKey()">
                  {{ choice.label }}
                </option>
              }
            </select>
          }
        }
        <div class="row spread">
          <button type="button" (click)="later.emit()">{{ t().prompts.later }}</button>
          <button class="primary" type="submit" [disabled]="busy()">
            {{ t().prompts.answer }}
          </button>
        </div>
      </form>
    </dialog>
  `,
})
export class PromptDialog {
  readonly prompt = input.required<StationPrompt>();
  readonly station = input.required<Station>();
  readonly fields = input.required<readonly FieldDetail[]>();
  readonly tables = input.required<readonly TableInfo[]>();
  readonly later = output();
  protected readonly t = inject(I18n).t;
  private readonly api = inject(Api);
  private readonly notices = inject(Notices);
  protected readonly busy = signal(false);

  private readonly slot = computed(() => {
    const prompt = this.prompt();
    return prompt.kind === 'newRound'
      ? this.station().slots.find((s) => s.id === prompt.slotId)
      : undefined;
  });
  protected readonly fieldLabel = computed(() => {
    const prompt = this.prompt();
    if (prompt.kind !== 'requiredField') return '';
    return this.fields().find((f) => f.id === prompt.fieldId)?.label ?? prompt.fieldId;
  });
  protected readonly slotLabel = computed(() => {
    const slot = this.slot();
    return slot === undefined ? '' : this.t().direct.slot(slot.id, slot.label);
  });
  protected readonly currentKey = computed(() => {
    const slot = this.slot();
    return slot === undefined ? '' : targetKey(slot.target);
  });
  protected readonly choices = computed(() => {
    const slot = this.slot();
    return slot === undefined ? [] : targetChoices(this.t(), this.tables(), slot.target);
  });

  protected async submit(form: HTMLFormElement): Promise<void> {
    const answer = String(new FormData(form).get('answer') ?? '');
    const prompt = this.prompt();
    const stationId = this.station().id;
    this.busy.set(true);
    if (prompt.kind === 'requiredField') {
      await this.notices.attempt(this.api.answer(stationId, prompt.fieldId, answer));
    } else {
      const target = parseTargetKey(answer);
      if (target !== null) {
        await this.notices.attempt(this.api.setSlot(stationId, prompt.slotId, { target }));
      }
    }
    this.busy.set(false);
  }
}
