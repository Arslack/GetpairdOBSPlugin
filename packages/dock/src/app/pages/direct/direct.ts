import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import {
  promptKey,
  type FieldDetail,
  type Slot,
  type StationPrompt,
  type TableInfo,
} from '@texte-distant/shared';
import { Api } from '../../core/api';
import { parseTargetKey, tableLabel, targetChoices, targetKey } from '../../core/format';
import { I18n } from '../../core/i18n';
import { Live } from '../../core/live';
import { Notices } from '../../core/notices';
import { SourceList } from '../../core/sources';
import { readStored, writeStored } from '../../core/storage';
import { SourceStatus } from '../../ui/source-status';
import { FieldTable } from './field-table';
import { PromptDialog } from './prompt-dialog';

const STATION_KEY = 'td.station';

/** Live control of a station (PLAN.md §15.1): Source state, fields, slots and prompts. */
@Component({
  selector: 'td-direct',
  imports: [FieldTable, PromptDialog, SourceStatus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (live.stations().length === 0) {
      <p class="card muted">{{ t().direct.noStation }}</p>
    } @else {
      <div class="row spread">
        <label class="row">
          {{ t().direct.station }}
          <select (change)="choose($any($event.target).value)">
            @for (s of live.stations(); track s.id) {
              <option [value]="s.id" [selected]="s.id === stationId()">{{ s.name }}</option>
            }
          </select>
        </label>
        <button class="danger" [disabled]="station() === undefined" (click)="allManual()">
          {{ t().direct.allManual }}
        </button>
      </div>
      @if (station(); as station) {
        <section class="card">
          @if (source(); as source) {
            <td-source-status [source]="source" />
          } @else {
            <p class="tone-error">{{ t().direct.noSource }}</p>
          }
        </section>

        @if (laterPrompts().length > 0) {
          <div class="banner tone-warn row spread">
            <span>{{ t().prompts.pending(laterPrompts().length) }}</span>
            <button class="small" (click)="later.set([])">{{ t().prompts.answer }}</button>
          </div>
        }

        <section class="card">
          <h2>{{ t().direct.global }}</h2>
          <td-field-table [station]="station" [fields]="globalFields()" />
        </section>

        @for (view of slotViews(); track view.slot.id) {
          @let slot = view.slot;
          <section class="card" [class.locked]="slot.locked">
            <div class="row spread">
              <h2>{{ t().direct.slot(slot.id, slot.label) }}</h2>
              <button
                [class.on]="slot.locked"
                [title]="t().direct.onAirHint"
                (click)="setLocked(slot)"
              >
                {{ t().direct.onAir }}
              </button>
            </div>
            <label class="row">
              {{ t().direct.target }}
              <select class="grow" (change)="setTarget(slot, $any($event.target).value)">
                @for (choice of view.choices; track choice.key) {
                  <option [value]="choice.key" [selected]="choice.key === view.key">
                    {{ choice.label }}
                  </option>
                }
              </select>
            </label>
            @if (view.following; as match) {
              <p class="muted">{{ t().direct.following(match) }}</p>
            }
            @if (view.status?.awaitingChoice) {
              <p class="banner tone-warn">{{ t().direct.awaitingChoice }}</p>
            } @else if (view.status && !view.status.found) {
              <p class="banner tone-warn">{{ t().direct.notFound }}</p>
            }
            <td-field-table [station]="station" [fields]="view.fields" />
          </section>
        }

        @if (prompt(); as prompt) {
          <td-prompt-dialog
            [prompt]="prompt"
            [station]="station"
            [fields]="fields()"
            [tables]="tables()"
            (later)="postpone(prompt)"
          />
        }
      }
    }
  `,
})
export class Direct {
  private readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly live = inject(Live);
  private readonly api = inject(Api);
  private readonly notices = inject(Notices);
  private readonly sources = inject(SourceList);

  /** Station chosen in this browser; the first one when it does not exist (any more). */
  private readonly chosen = signal(readStored(STATION_KEY));
  protected readonly stationId = computed(() => {
    const stations = this.live.stations();
    const chosen = this.chosen();
    return stations.find((s) => s.id === chosen)?.id ?? stations[0]?.id ?? null;
  });
  /** Every `stations` message brings new objects: only a real change counts. */
  protected readonly station = computed(
    () => this.live.stations().find((s) => s.id === this.stationId()),
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  private readonly sourceId = computed(() => this.station()?.sourceId);
  /** The catalogue depends on the game profile: forced by the Source, or found by the site. */
  private readonly profileHint = computed(() => {
    const sourceId = this.sourceId();
    if (sourceId === undefined) return '';
    const status = this.live.sourceStates()[sourceId]?.status ?? '';
    return `${this.source()?.profileId ?? ''}:${status}`;
  });
  protected readonly source = computed(() =>
    this.sources.list().find((s) => s.id === this.sourceId()),
  );
  protected readonly fields = signal<readonly FieldDetail[]>([]);
  protected readonly globalFields = computed(() => this.fields().filter((f) => f.slotId === null));
  protected readonly tables = signal<readonly TableInfo[]>([]);
  /** Matches followed by the slots: the tables change with them (new round…). */
  private readonly followed = computed(() =>
    this.live
      .slots()
      .map((s) => `${s.slotId}:${s.pairingId}:${s.found}`)
      .join(),
  );

  /** What each slot card shows. */
  protected readonly slotViews = computed(() => {
    const t = this.t();
    const tables = this.tables();
    const fields = this.fields();
    const statuses = this.live.slots();
    return (this.station()?.slots ?? []).map((slot) => {
      const status = statuses.find((s) => s.slotId === slot.id);
      const table = tables.find((tb) => tb.pairingId === status?.pairingId);
      return {
        slot,
        status,
        key: targetKey(slot.target),
        choices: targetChoices(t, tables, slot.target),
        following: table === undefined ? null : tableLabel(t, table),
        fields: fields.filter((f) => f.slotId === slot.id),
      };
    });
  });

  /** Prompts put off with « Plus tard », asked again from the banner. */
  protected readonly later = signal<readonly string[]>([]);
  protected readonly laterPrompts = computed(() =>
    this.live.prompts().filter((p) => this.later().includes(promptKey(p))),
  );
  protected readonly prompt = computed(() =>
    this.live.prompts().find((p) => !this.later().includes(promptKey(p))),
  );

  /** Number of the last fields request: older answers are dropped. */
  private request = 0;

  constructor() {
    void this.sources.reload();
    effect(() => this.live.watch(this.stationId()));
    // Labels and settings: again for another station, language or setting. The values
    // themselves come live (`Live.values`, `Live.apiValues`).
    effect(() => {
      this.station();
      this.i18n.language();
      this.profileHint();
      untracked(() => void this.loadFields());
    });
    effect(() => {
      this.sourceId();
      this.followed();
      untracked(() => this.loadTables());
    });
    // A prompt closed by the server is asked at once the next time it comes back.
    effect(() => {
      const open = this.live.prompts().map(promptKey);
      untracked(() => this.later.update((later) => later.filter((key) => open.includes(key))));
    });
  }

  protected choose(stationId: string): void {
    this.chosen.set(stationId);
    writeStored(STATION_KEY, stationId);
  }

  protected postpone(prompt: StationPrompt): void {
    this.later.update((later) => [...later, promptKey(prompt)]);
  }

  protected setTarget(slot: Slot, key: string): void {
    const target = parseTargetKey(key);
    const station = this.station();
    if (target !== null && station !== undefined) {
      void this.notices.run(this.api.setSlot(station.id, slot.id, { target }));
    }
  }

  protected setLocked(slot: Slot): void {
    const station = this.station();
    if (station !== undefined) {
      void this.notices.run(this.api.setLocked(station.id, slot.id, !slot.locked));
    }
  }

  protected allManual(): void {
    const station = this.station();
    if (station !== undefined && confirm(this.t().direct.allManualConfirm)) {
      void this.notices.run(this.api.allManual(station.id));
    }
  }

  private loadTables(): void {
    const sourceId = this.sourceId();
    if (sourceId === undefined) return;
    this.api.tables(sourceId).then(
      (tables) => {
        if (this.sourceId() === sourceId) this.tables.set(tables);
      },
      () => {
        if (this.sourceId() === sourceId) this.tables.set([]); // no snapshot yet: no table
      },
    );
  }

  private async loadFields(): Promise<void> {
    const request = ++this.request;
    const stationId = this.stationId();
    if (stationId === null) {
      this.fields.set([]);
      return;
    }
    const fields = await this.notices.attempt(this.api.fields(stationId));
    if (fields !== undefined && request === this.request) this.fields.set(fields);
  }
}
