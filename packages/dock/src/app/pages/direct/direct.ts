import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type {
  FieldDetail,
  Slot,
  SourceView,
  StationPrompt,
  TableInfo,
} from '@texte-distant/shared';
import { filter } from 'rxjs';
import { Api } from '../../core/api';
import { parseTargetKey, tableLabel, targetChoices, targetKey } from '../../core/format';
import { I18n } from '../../core/i18n';
import { Live, samePrompt } from '../../core/live';
import { Notices } from '../../core/notices';
import { readStored, writeStored } from '../../core/storage';
import { SourceStatus } from '../../ui/source-status';
import { FieldTable } from './field-table';
import { PromptDialog } from './prompt-dialog';

const STATION_KEY = 'td.station';
/** Field details (site values) are fetched again this long after the values changed. */
export const FIELDS_REFRESH_MS = 1000;
/** Changes alone do not refresh the details: the timer changes every second. */
const TIMER_FIELD = 'round.timer';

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
          <select [value]="stationId() ?? ''" (change)="choose($any($event.target).value)">
            @for (s of live.stations(); track s.id) {
              <option [value]="s.id">{{ s.name }}</option>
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

        @for (slot of station.slots; track slot.id) {
          @let status = slotStatus(slot.id);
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
              <select
                class="grow"
                [value]="key(slot)"
                (focus)="loadTables()"
                (change)="setTarget(slot, $any($event.target).value)"
              >
                @for (choice of choices(slot); track choice.key) {
                  <option [value]="choice.key">{{ choice.label }}</option>
                }
              </select>
            </label>
            @if (following(status?.pairingId ?? null); as match) {
              <p class="muted">{{ t().direct.following(match) }}</p>
            }
            @if (status?.awaitingChoice) {
              <p class="banner tone-warn">{{ t().direct.awaitingChoice }}</p>
            } @else if (status && !status.found) {
              <p class="banner tone-warn">{{ t().direct.notFound }}</p>
            }
            <td-field-table [station]="station" [fields]="slotFields(slot.id)" />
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
  protected readonly t = inject(I18n).t;
  protected readonly live = inject(Live);
  private readonly i18n = inject(I18n);
  private readonly api = inject(Api);
  private readonly notices = inject(Notices);

  /** Station chosen in this browser; the first one when it does not exist (any more). */
  private readonly chosen = signal(readStored(STATION_KEY));
  protected readonly stationId = computed(() => {
    const stations = this.live.stations();
    const chosen = this.chosen();
    return stations.find((s) => s.id === chosen)?.id ?? stations[0]?.id ?? null;
  });
  protected readonly station = computed(() =>
    this.live.stations().find((s) => s.id === this.stationId()),
  );
  /** Changes only with the Source, not with every setting of the station. */
  private readonly sourceId = computed(() => this.station()?.sourceId);
  private readonly sources = signal<readonly SourceView[]>([]);
  protected readonly source = computed(() => this.sources().find((s) => s.id === this.sourceId()));
  protected readonly fields = signal<readonly FieldDetail[]>([]);
  protected readonly globalFields = computed(() => this.fields().filter((f) => f.slotId === null));
  private readonly fieldsBySlot = computed(() => {
    const bySlot = new Map<string, FieldDetail[]>();
    for (const field of this.fields()) {
      if (field.slotId !== null)
        bySlot.set(field.slotId, [...(bySlot.get(field.slotId) ?? []), field]);
    }
    return bySlot;
  });
  protected readonly tables = signal<readonly TableInfo[]>([]);

  /** Prompts put off with « Plus tard », asked again from the banner. */
  protected readonly later = signal<readonly StationPrompt[]>([]);
  protected readonly laterPrompts = computed(() =>
    this.live.prompts().filter((p) => this.later().some((l) => samePrompt(l, p))),
  );
  protected readonly prompt = computed(() =>
    this.live.prompts().find((p) => !this.later().some((l) => samePrompt(l, p))),
  );

  private refresh: ReturnType<typeof setTimeout> | null = null;
  /** Number of the last fields request: older answers are dropped. */
  private request = 0;

  constructor() {
    effect(() => this.live.watch(this.stationId()));
    // A new station, language or setting: details again now.
    effect(() => {
      this.station();
      this.i18n.language();
      untracked(() => this.loadFields(0));
    });
    // Tables and Sources of the station, again when the slots move (new round…).
    effect(() => {
      this.sourceId();
      this.live.slots();
      untracked(() => this.loadTables());
    });
    effect(() => {
      this.sourceId();
      untracked(() => void this.loadSources());
    });
    // A prompt closed by the server is asked at once the next time it comes back.
    effect(() => {
      const prompts = this.live.prompts();
      untracked(() =>
        this.later.update((later) => later.filter((l) => prompts.some((p) => samePrompt(l, p)))),
      );
    });
    this.live.changes
      .pipe(
        filter((ids) => ids.some((id) => id !== TIMER_FIELD)),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.loadFields(FIELDS_REFRESH_MS));
    inject(DestroyRef).onDestroy(() => {
      if (this.refresh !== null) clearTimeout(this.refresh);
    });
  }

  protected choose(stationId: string): void {
    this.chosen.set(stationId);
    writeStored(STATION_KEY, stationId);
  }

  protected slotFields(slotId: string): readonly FieldDetail[] {
    return this.fieldsBySlot().get(slotId) ?? [];
  }

  protected slotStatus(slotId: string) {
    return this.live.slots().find((s) => s.slotId === slotId);
  }

  protected key(slot: Slot): string {
    return targetKey(slot.target);
  }

  protected choices(slot: Slot) {
    return targetChoices(this.t(), this.tables(), slot.target);
  }

  /** The match followed, from the tables of the round. */
  protected following(pairingId: string | null): string | null {
    const table = this.tables().find((t) => t.pairingId === pairingId);
    return table === undefined ? null : tableLabel(this.t(), table);
  }

  protected postpone(prompt: StationPrompt): void {
    this.later.update((later) => [...later, prompt]);
  }

  protected setTarget(slot: Slot, key: string): void {
    const target = parseTargetKey(key);
    const station = this.station();
    if (target !== null && station !== undefined) {
      void this.notices.attempt(this.api.setSlot(station.id, slot.id, { target }));
    }
  }

  protected setLocked(slot: Slot): void {
    const station = this.station();
    if (station !== undefined)
      void this.notices.attempt(this.api.setLocked(station.id, slot.id, !slot.locked));
  }

  protected allManual(): void {
    const station = this.station();
    if (station !== undefined && confirm(this.t().direct.allManualConfirm)) {
      void this.notices.attempt(this.api.allManual(station.id));
    }
  }

  protected loadTables(): void {
    const sourceId = this.sourceId();
    if (sourceId === undefined) return;
    this.api.tables(sourceId).then(
      (tables) => {
        if (this.sourceId() === sourceId) this.tables.set(tables);
      },
      () => this.tables.set([]), // no snapshot yet: no table to offer
    );
  }

  private async loadSources(): Promise<void> {
    const sources = await this.notices.attempt(this.api.sources());
    if (sources !== undefined) this.sources.set(sources);
  }

  private loadFields(delayMs: number): void {
    if (this.refresh !== null) clearTimeout(this.refresh);
    this.refresh = setTimeout(() => {
      this.refresh = null;
      void this.fetchFields();
    }, delayMs);
  }

  private async fetchFields(): Promise<void> {
    const request = ++this.request;
    const stationId = this.stationId();
    if (stationId === null) {
      this.fields.set([]);
      return;
    }
    try {
      const fields = await this.api.fields(stationId);
      if (request === this.request) this.fields.set(fields);
    } catch (error) {
      if (request === this.request) this.notices.show('error', (error as Error).message);
    }
  }
}
