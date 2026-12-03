import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  type OnInit,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  FEATURED_SLOTS,
  lineTemplatesSchema,
  templatesFor,
  type FeaturedSlot,
  type Slot,
  type Station,
  type StationTemplates,
} from '@texte-distant/shared';
import { Api } from '../core/api';
import { targetLabel } from '../core/format';
import { I18n } from '../core/i18n';
import { Live } from '../core/live';
import { Notices } from '../core/notices';
import { SourceList } from '../core/sources';

/** Slot being added (`isNew`) or edited. */
interface SlotDraft {
  stationId: string;
  isNew: boolean;
  id: string;
  label: string;
  kind: 'featured' | 'table';
  n: FeaturedSlot;
  table: string;
  onNewRound: 'keep' | 'prompt';
}

/** Token to copy into the OBS plugin, shown once. */
interface ShownToken {
  station: string;
  stationId: string;
  token: string;
}

/** Stations (PLAN.md §15.3): Source, line templates, slots and plugin token. */
@Component({
  selector: 'td-stations',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ t().stations.title }}</h1>

    @if (token(); as shown) {
      <section class="card banner tone-info">
        <h2>{{ t().stations.token }} — {{ shown.station }}</h2>
        <p>{{ t().stations.tokenOnce }}</p>
        <dl class="facts">
          <dt>{{ t().stations.serverUrl }}</dt>
          <dd class="row">
            <code class="token grow">{{ serverUrl }}</code>
            <button class="small" (click)="copy(serverUrl)">{{ t().common.copy }}</button>
          </dd>
          <dt>{{ t().stations.stationId }}</dt>
          <dd class="row">
            <code class="token grow">{{ shown.stationId }}</code>
            <button class="small" (click)="copy(shown.stationId)">{{ t().common.copy }}</button>
          </dd>
          <dt>{{ t().stations.tokenLabel }}</dt>
          <dd class="row">
            <code class="token grow">{{ shown.token }}</code>
            <button class="small" (click)="copy(shown.token)">{{ t().common.copy }}</button>
          </dd>
        </dl>
        <div class="row spread">
          <span></span>
          <button class="small" (click)="token.set(null)">{{ t().common.close }}</button>
        </div>
      </section>
    }

    @if (sources().length === 0) {
      <p class="card muted">{{ t().stations.needSource }}</p>
    } @else {
      <form class="card row" (ngSubmit)="create()">
        <input
          class="grow"
          name="name"
          required
          [placeholder]="t().stations.name"
          [(ngModel)]="newName"
        />
        <select name="source" [(ngModel)]="newSource">
          @for (source of sources(); track source.id) {
            <option [value]="source.id">{{ source.name }}</option>
          }
        </select>
        <button class="primary" type="submit">{{ t().stations.add }}</button>
      </form>
    }

    @for (station of live.stations(); track station.id) {
      <section class="card form">
        <div class="row">
          <label class="grow">
            {{ t().stations.name }}
            <input
              [value]="station.name"
              (change)="update(station, { name: $any($event.target).value })"
            />
          </label>
          <label class="grow">
            {{ t().stations.source }}
            <select
              [value]="station.sourceId"
              (change)="update(station, { sourceId: $any($event.target).value })"
            >
              @for (source of sources(); track source.id) {
                <option [value]="source.id">{{ source.name }}</option>
              }
            </select>
          </label>
        </div>

        <p class="row">
          <span class="muted">{{ t().stations.stationId }}</span>
          <code>{{ station.id }}</code>
          <button class="small" (click)="copy(station.id)">{{ t().common.copy }}</button>
        </p>

        <h3>{{ t().stations.slots }}</h3>
        @for (slot of station.slots; track slot.id) {
          <div class="row spread">
            <span>
              <strong>{{ t().direct.slot(slot.id, slot.label) }}</strong> — {{ targetText(slot) }} ·
              {{ slot.onNewRound === 'keep' ? t().stations.keep : t().stations.prompt }}
            </span>
            <span class="row">
              <button class="small" (click)="editSlot(station, slot)">{{ t().common.edit }}</button>
              <button class="small danger" (click)="removeSlot(station, slot)">
                {{ t().common.delete }}
              </button>
            </span>
          </div>
        }
        @let draft = slotDraft();
        @if (draft?.stationId === station.id && draft) {
          <form class="form card" (ngSubmit)="saveSlot(draft)">
            <div class="row">
              <label>
                {{ t().stations.slotId }}
                <input
                  name="id"
                  required
                  maxlength="8"
                  size="4"
                  [disabled]="!draft.isNew"
                  [(ngModel)]="draft.id"
                />
              </label>
              <label class="grow">
                {{ t().stations.slotLabel }}
                <input name="label" [(ngModel)]="draft.label" />
              </label>
            </div>
            <div class="row">
              <label>
                {{ t().stations.targetKind }}
                <select name="kind" [(ngModel)]="draft.kind">
                  <option value="featured">{{ t().stations.targetFeatured }}</option>
                  <option value="table">{{ t().stations.targetTable }}</option>
                </select>
              </label>
              @if (draft.kind === 'featured') {
                <select name="n" [(ngModel)]="draft.n">
                  @for (n of featured; track n) {
                    <option [ngValue]="n">{{ n }}</option>
                  }
                </select>
              } @else {
                <input name="table" required size="6" [(ngModel)]="draft.table" />
              }
            </div>
            <label>
              {{ t().stations.onNewRound }}
              <select name="onNewRound" [(ngModel)]="draft.onNewRound">
                <option value="keep">{{ t().stations.keep }}</option>
                <option value="prompt">{{ t().stations.prompt }}</option>
              </select>
            </label>
            <div class="row spread">
              <button type="button" (click)="slotDraft.set(null)">{{ t().common.cancel }}</button>
              <button class="primary" type="submit">{{ t().common.save }}</button>
            </div>
          </form>
        } @else {
          <button class="small" (click)="editSlot(station, null)">
            {{ t().stations.addSlot }}
          </button>
        }

        <details>
          <summary>{{ t().stations.templates }}</summary>
          <p class="hint">{{ t().stations.templatesHint }}</p>
          @for (key of templateKeys; track key) {
            <label>
              {{ t().stations.templateLabels[key] }}
              <input
                [value]="station.templates[key] ?? ''"
                [placeholder]="defaults()[key]"
                (change)="setTemplate(station, key, $any($event.target).value)"
              />
            </label>
          }
        </details>

        <div class="row spread">
          <button (click)="regenerate(station)">{{ t().stations.regenerate }}</button>
          <button class="danger" (click)="remove(station)">{{ t().common.delete }}</button>
        </div>
      </section>
    } @empty {
      <p class="card muted">{{ t().stations.empty }}</p>
    }
  `,
})
export class Stations implements OnInit {
  private readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly live = inject(Live);
  private readonly api = inject(Api);
  private readonly notices = inject(Notices);
  protected readonly featured = FEATURED_SLOTS;
  protected readonly templateKeys = lineTemplatesSchema.keyof().options;
  private readonly sourceList = inject(SourceList);
  protected readonly sources = this.sourceList.list;
  protected readonly token = signal<ShownToken | null>(null);
  protected readonly slotDraft = signal<SlotDraft | null>(null);
  protected readonly defaults = computed(() => templatesFor({}, this.i18n.language()));
  /** Address of the server as this browser reaches it (`/dock/` → `/`). */
  protected readonly serverUrl = new URL('..', inject(DOCUMENT).baseURI).href.replace(/\/$/, '');
  protected newName = '';
  protected newSource = '';

  async ngOnInit(): Promise<void> {
    await this.sourceList.reload();
    this.newSource = this.sources()[0]?.id ?? '';
  }

  protected targetText(slot: Slot): string {
    return targetLabel(this.t(), slot.target);
  }

  protected async create(): Promise<void> {
    const created = await this.notices.attempt(
      this.api.createStation(this.newName, this.newSource),
    );
    if (created === undefined) return;
    this.newName = '';
    this.token.set({
      station: created.station.name,
      stationId: created.station.id,
      token: created.token,
    });
  }

  protected update(station: Station, patch: { name?: string; sourceId?: string }): void {
    void this.notices.attempt(this.api.updateStation(station.id, patch));
  }

  protected setTemplate(station: Station, key: keyof StationTemplates, value: string): void {
    // An empty template goes back to the built-in one.
    const templates: StationTemplates = Object.fromEntries(
      Object.entries({ ...station.templates, [key]: value }).filter(([, text]) => text?.trim()),
    );
    void this.notices.attempt(this.api.updateStation(station.id, { templates }));
  }

  protected async regenerate(station: Station): Promise<void> {
    if (!confirm(this.t().stations.regenerateConfirm)) return;
    const result = await this.notices.attempt(this.api.regenerateToken(station.id));
    if (result !== undefined) {
      this.token.set({ station: station.name, stationId: station.id, token: result.token });
    }
  }

  protected remove(station: Station): void {
    if (confirm(this.t().stations.deleteConfirm(station.name))) {
      void this.notices.attempt(this.api.deleteStation(station.id));
    }
  }

  protected editSlot(station: Station, slot: Slot | null): void {
    const target = slot?.target ?? { kind: 'featured', n: 1 };
    this.slotDraft.set({
      stationId: station.id,
      isNew: slot === null,
      id: slot?.id ?? nextSlotId(station),
      label: slot?.label ?? '',
      kind: target.kind,
      n: target.kind === 'featured' ? target.n : 1,
      table: target.kind === 'table' ? target.table : '',
      onNewRound: slot?.onNewRound ?? 'keep',
    });
  }

  protected async saveSlot(draft: SlotDraft): Promise<void> {
    const target =
      draft.kind === 'featured'
        ? { kind: 'featured' as const, n: draft.n }
        : { kind: 'table' as const, table: draft.table };
    const saved = await this.notices.attempt(
      this.api.setSlot(draft.stationId, draft.id, {
        label: draft.label,
        target,
        onNewRound: draft.onNewRound,
      }),
    );
    if (saved !== undefined) this.slotDraft.set(null);
  }

  protected removeSlot(station: Station, slot: Slot): void {
    if (confirm(this.t().stations.deleteSlotConfirm(slot.id))) {
      void this.notices.attempt(this.api.deleteSlot(station.id, slot.id));
    }
  }

  protected async copy(text: string): Promise<void> {
    if (await this.notices.run(navigator.clipboard.writeText(text)))
      this.notices.show('ok', this.t().common.copied);
  }
}

/** First free letter: A, B, C… */
export function nextSlotId(station: Station): string {
  const used = new Set(station.slots.map((s) => s.id));
  for (let code = 65; code <= 90; code++) {
    const id = String.fromCharCode(code);
    if (!used.has(id)) return id;
  }
  return '';
}
