import { EventEmitter } from 'node:events';
import {
  AUTO_PROFILE,
  fieldConfigPatchSchema,
  promptKey,
  msg,
  selectProfile,
  slotSchema,
  stationSchema,
  type FieldConfigChange,
  type FieldDetail,
  type FieldConfigPatch,
  type FieldInfo,
  type FieldValue,
  type GameProfile,
  getLanguage,
  type Language,
  templatesFor,
  type Pairing,
  type Slot,
  type SlotTarget,
  type SlotStatusMessage,
  type SourceState,
  type SourceStatus,
  type Station,
  type StationPrompt,
  type StationTemplatesPatch,
  type TournamentSnapshot,
} from '@texte-distant/shared';
import type * as z from 'zod';
import { buildCatalog, isStationField, parseFieldId } from '../fields/catalog.js';
import { extractValue, findSlotPairing, type ExtractContext } from '../fields/extract.js';
import { effectiveConfig, resolveField } from '../fields/resolve.js';
import type { SourceManager, SourceManagerEvents } from '../sources/source-manager.js';
import type { ConfigStore } from '../storage/config-store.js';
import type { SecretStore } from '../storage/secret-store.js';
import type { StateStore, StationState } from '../storage/state-store.js';
import {
  findByIdOrName,
  findByIdOrThrow,
  NOT_FOUND,
  parseOrThrow,
  randomToken,
  sameSecret,
  slugId,
  UserError,
  withoutUndefined,
} from '../util.js';

/** Station management failure; see `UserError`. */
export class StationError extends UserError {
  override readonly name = 'StationError';
}

/** What the station manager needs from the Sources. */
export type StationSources = Pick<SourceManager, 'get' | 'getSnapshot' | 'getState'> &
  Pick<EventEmitter<SourceManagerEvents>, 'on' | 'off'>;

export type SlotStatus = SlotStatusMessage;
type SlotRuntime = Omit<SlotStatus, 'slotId'>;

export interface StationManagerEvents {
  stations: [stations: readonly Station[]];
  /** Only the values that changed. */
  values: [stationId: string, values: Record<string, FieldValue>];
  /** Only the site values that changed (dock "API" column). */
  apiValues: [stationId: string, values: Record<string, string | null>];
  prompt: [stationId: string, prompt: StationPrompt];
  /** A prompt is no longer needed (answered, value back from the site, slot or match gone). */
  promptClosed: [stationId: string, prompt: StationPrompt];
  slots: [stationId: string, slots: SlotStatus[]];
  /** The field list of the station changed (slots, game profile): sent to its plugins. */
  catalog: [stationId: string];
  /** New token: connections opened with the old one must be closed. */
  token: [stationId: string];
}

export interface StationManagerDeps {
  config: ConfigStore;
  secrets: SecretStore;
  state: StateStore;
  sources: StationSources;
  profiles: readonly GameProfile[];
  now?: () => Date;
}

export interface SlotInput {
  id: string;
  label?: string;
  target?: Slot['target'];
  onNewRound?: Slot['onNewRound'];
  locked?: boolean;
}

interface Runtime {
  profileId: string | null;
  roundNumber: number | null;
  slots: Map<string, SlotRuntime>;
  values: Map<string, FieldValue>;
  /** Value read from the site for each field at the last computation (dock "API" column). */
  apiValues: Map<string, string | null>;
  answers: Map<string, string>;
  /** Prompts currently open, by `promptKey`, each emitted once. */
  prompts: Map<string, StationPrompt>;
  /** Rendered lists of the last snapshot: only a new snapshot or new settings re-render them. */
  lists: { key: readonly unknown[]; values: Map<string, string | null> } | null;
  /** A slot state was changed outside `followSlots` (end of a "choose the table" wait). */
  slotsTouched: boolean;
  /** Field list of the last computation (server language) and its JSON, for the `catalog` event. */
  catalog: readonly FieldInfo[] | null;
  catalogKey: string;
}

const TOKEN_KEY = (stationId: string) => `station:${stationId}`;
const TIMER_FIELD = 'round.timer';

/**
 * Stations, their slots and field settings (PLAN.md §11–12). Recomputes the values of every
 * station of a Source on each snapshot, status change and timer tick, and emits only what
 * changed. Tokens are kept encrypted with the secrets; the last values in `state.json`.
 */
export class StationManager extends EventEmitter<StationManagerEvents> {
  private readonly runtimes = new Map<string, Runtime>();
  /** Stations are immutable (replaced on change): their object is the cache key. */
  private readonly catalogs = new WeakMap<
    Station,
    { profile: GameProfile; byLanguage: Map<Language, FieldInfo[]> }
  >();
  private readonly statuses = new Map<string, SourceStatus>();
  private readonly now: () => Date;
  private started = false;
  private readonly onSource = (sourceId: string) => this.recomputeSource(sourceId);
  private readonly onSources = () => this.recomputeAll();
  /** Each poll reports a new state (latency…); only a change of status matters here. */
  private readonly onState = (sourceId: string, state: SourceState) => {
    if (this.statuses.get(sourceId) === state.status) return;
    this.statuses.set(sourceId, state.status);
    this.recomputeSource(sourceId);
  };

  constructor(private readonly deps: StationManagerDeps) {
    super();
    this.now = deps.now ?? (() => new Date());
  }

  get stations(): readonly Station[] {
    return this.deps.config.stations;
  }

  /** Station by id or by name (case-insensitive). */
  find(idOrName: string): Station {
    const station = findByIdOrName(this.stations, idOrName);
    if (station === undefined) {
      throw new StationError(msg.stations.notFound(idOrName), { code: NOT_FOUND });
    }
    return station;
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    const { sources } = this.deps;
    sources.on('snapshot', this.onSource);
    sources.on('timer', this.onSource);
    sources.on('state', this.onState);
    sources.on('sources', this.onSources);
    this.recomputeAll();
  }

  async stop(): Promise<void> {
    if (this.started) {
      const { sources } = this.deps;
      sources.off('snapshot', this.onSource);
      sources.off('timer', this.onSource);
      sources.off('state', this.onState);
      sources.off('sources', this.onSources);
      this.started = false;
    }
    await this.deps.state.flush();
  }

  // --- Reading ---------------------------------------------------------------------------

  /** Station by exact id, `undefined` when unknown. */
  get(stationId: string): Station | undefined {
    return this.stations.find((s) => s.id === stationId);
  }

  /**
   * Catalogue with the displayed values, the site's values and the settings in force (dock,
   * `GET …/fields`), labelled in `language`.
   */
  fields(stationId: string, language: Language = getLanguage()): FieldDetail[] {
    const station = this.station(stationId);
    const profile = this.profileFor(station);
    const rt = this.existingRuntime(stationId);
    const format = this.formatOf(station, rt);
    return this.catalogFor(profile, station, language).map((field) => ({
      ...field,
      value: rt.values.get(field.id) ?? null,
      apiValue: rt.apiValues.get(field.id) ?? null,
      config: effectiveConfig(field.id, profile, station, format),
    }));
  }

  profile(stationId: string): GameProfile {
    return this.profileFor(this.station(stationId));
  }

  catalog(stationId: string, language: Language = getLanguage()): FieldInfo[] {
    const station = this.station(stationId);
    return this.catalogFor(this.profileFor(station), station, language);
  }

  values(stationId: string): Record<string, FieldValue> {
    return Object.fromEntries(this.existingRuntime(stationId).values);
  }

  apiValues(stationId: string): Record<string, string | null> {
    return Object.fromEntries(this.existingRuntime(stationId).apiValues);
  }

  slotStatus(stationId: string): SlotStatus[] {
    return slotStatuses(this.existingRuntime(stationId));
  }

  prompts(stationId: string): StationPrompt[] {
    return [...this.existingRuntime(stationId).prompts.values()];
  }

  /** `token` is the token of the station (constant-time comparison). */
  verifyToken(stationId: string, token: string): boolean {
    const stored = this.deps.secrets.get(TOKEN_KEY(stationId))['token'];
    return stored !== undefined && stored !== '' && sameSecret(token, stored);
  }

  /** Token of the station; never empty (a missing token is an error, not "no token"). */
  token(stationId: string): string {
    const token = this.deps.secrets.get(TOKEN_KEY(this.station(stationId).id))['token'];
    if (token === undefined || token === '') throw new StationError(msg.stations.noToken);
    return token;
  }

  // --- Stations --------------------------------------------------------------------------

  /** New station following featured slot 1 in slot A. */
  async create(input: { name: string; sourceId: string }): Promise<Station> {
    const station = parse(stationSchema, {
      id: slugId(input.name, 'poste'),
      name: input.name,
      sourceId: input.sourceId,
      slots: [{ id: 'A', target: { kind: 'featured', n: 1 } }],
    });
    await this.saveStations([...this.stations, station]); // refuses an unknown Source
    await this.writeNewToken(station.id);
    this.recompute(station);
    return station;
  }

  async update(
    stationId: string,
    patch: { name?: string; sourceId?: string; templates?: StationTemplatesPatch },
  ): Promise<Station> {
    const current = this.station(stationId);
    if (patch.sourceId !== undefined && patch.sourceId !== current.sourceId) {
      // Checked before forgetting anything (the save would refuse it, too late).
      if (!this.deps.config.sources.some((s) => s.id === patch.sourceId)) {
        throw new StationError(msg.sources.notFound(patch.sourceId), { code: NOT_FOUND });
      }
      // Another tournament: rounds, matches, values and answers of the old one no longer apply.
      // The field list sent to the plugins is kept, so that a change of it is announced.
      const { catalog, catalogKey } = this.runtime(stationId);
      this.runtimes.delete(stationId);
      this.deps.state.set(stationId, undefined);
      Object.assign(this.runtime(stationId), { catalog, catalogKey });
    }
    return this.replace({
      ...current,
      ...(patch.name === undefined ? {} : { name: patch.name }),
      ...(patch.sourceId === undefined ? {} : { sourceId: patch.sourceId }),
      templates: patchTemplates(current.templates, patch.templates ?? {}),
    });
  }

  async remove(stationId: string): Promise<void> {
    this.station(stationId);
    await this.saveStations(this.stations.filter((s) => s.id !== stationId));
    this.runtimes.delete(stationId);
    this.deps.state.set(stationId, undefined);
    await this.deps.secrets.delete(TOKEN_KEY(stationId));
  }

  /** New random token: plugins using the old one are refused from then on. */
  async regenerateToken(stationId: string): Promise<string> {
    const token = await this.writeNewToken(this.station(stationId).id);
    this.emit('token', stationId);
    return token;
  }

  // --- Slots -----------------------------------------------------------------------------

  /** Creates or updates a slot; any change also ends a "choose the table" wait. */
  async setSlot(stationId: string, input: SlotInput): Promise<Station> {
    const station = this.station(stationId);
    const id = parse(slotSchema.shape.id, input.id);
    const current = station.slots.find((s) => s.id === id);
    if (current === undefined && input.target === undefined) {
      throw new StationError(msg.stations.slotNotFound(id));
    }
    const slot = parse(slotSchema, { ...current, ...withoutUndefined(input), id });
    const rt = this.runtime(stationId);
    const slotRuntime = rt.slots.get(id);
    if (slotRuntime?.awaitingChoice) {
      rt.slots.set(id, { ...slotRuntime, awaitingChoice: false });
      rt.slotsTouched = true; // announced (and saved) by the next computation
    }
    const slots = current
      ? station.slots.map((s) => (s.id === id ? slot : s))
      : [...station.slots, slot];
    return this.replace({ ...station, slots });
  }

  async removeSlot(stationId: string, slotId: string): Promise<Station> {
    const station = this.station(stationId);
    const id = parse(slotSchema.shape.id, slotId);
    if (!station.slots.some((s) => s.id === id)) {
      throw new StationError(msg.stations.slotNotFound(slotId));
    }
    const fields = Object.fromEntries(
      Object.entries(station.fields).filter(([key]) => !key.startsWith(slotPrefix(id))),
    );
    return this.replace({ ...station, slots: station.slots.filter((s) => s.id !== id), fields });
  }

  /** Chooses what an existing slot shows (the only slot change an operator may make). */
  setTarget(stationId: string, slotId: string, target: SlotTarget): Promise<Station> {
    if (!this.station(stationId).slots.some((s) => s.id === slotId)) {
      throw new StationError(msg.stations.slotNotFound(slotId));
    }
    return this.setSlot(stationId, { id: slotId, target });
  }

  /** "À l'antenne": freezes the values of the slot. */
  setLocked(stationId: string, slotId: string, locked: boolean): Promise<Station> {
    return this.setSlot(stationId, { id: slotId, locked });
  }

  // --- Fields ----------------------------------------------------------------------------

  /**
   * Changes the settings of one level (`p1.name` for every slot, or a full field id): the keys
   * given replace the stored ones, a `null` key is removed, the others are kept; `null` removes
   * the whole level.
   */
  async setFieldConfig(
    stationId: string,
    key: string,
    change: FieldConfigChange | null,
  ): Promise<Station> {
    const station = this.checkFieldKey(stationId, key);
    const merged = { ...station.fields[key], ...change };
    const value =
      change === null
        ? null
        : parse(
            fieldConfigPatchSchema,
            Object.fromEntries(Object.entries(merged).filter(([, v]) => v !== null)),
          );
    if (value?.override !== undefined && !isStationField(this.profileFor(station), station, key)) {
      // A typed value belongs to one displayed field, never to a whole level.
      throw new StationError(msg.stations.overrideNeedsField(key));
    }
    return this.replace({ ...station, fields: withField(station.fields, key, value) });
  }

  /** Value typed in the dock: shown as `FORCED` until ↺ (`resetField`). */
  async setManualValue(stationId: string, fieldId: string, text: string): Promise<Station> {
    const station = this.checkField(stationId, fieldId);
    const patch = { ...station.fields[fieldId], override: text };
    return this.replace({ ...station, fields: withField(station.fields, fieldId, patch) });
  }

  /** ↺: forgets the value typed in the dock; the field settings are untouched. */
  async resetField(stationId: string, fieldId: string): Promise<Station> {
    const station = this.checkField(stationId, fieldId);
    const patch = station.fields[fieldId];
    if (patch?.override === undefined) return station;
    const { override: _override, ...rest } = patch;
    return this.replace({ ...station, fields: withField(station.fields, fieldId, rest) });
  }

  /**
   * "Tout passer en manuel" (long outage): every value shown from the site becomes a typed
   * value. The timer (which keeps counting), the lists and empty or default values are left.
   */
  async allManual(stationId: string): Promise<Station> {
    const station = this.station(stationId);
    const fields = { ...station.fields };
    for (const [fieldId, value] of this.runtime(stationId).values) {
      if (fieldId === TIMER_FIELD || fieldId.startsWith('list.')) continue;
      if (value.origin === 'empty' || value.origin === 'default') continue;
      fields[fieldId] = { ...fields[fieldId], override: value.text };
    }
    return this.replace({ ...station, fields });
  }

  /** Answer to a "required field" prompt: used until the slot follows another match. */
  answerPrompt(stationId: string, fieldId: string, text: string): void {
    const station = this.checkField(stationId, fieldId);
    this.runtime(stationId).answers.set(fieldId, text);
    this.recompute(station);
  }

  // --- Computation -----------------------------------------------------------------------

  private recomputeAll(): void {
    for (const station of this.stations) this.recompute(station);
  }

  private recomputeSource(sourceId: string): void {
    for (const station of this.stations) if (station.sourceId === sourceId) this.recompute(station);
  }

  private recompute(station: Station): void {
    const rt = this.runtime(station.id);
    const { sources } = this.deps;
    const snapshot = sources.getSnapshot(station.sourceId);
    const status = sources.getState(station.sourceId)?.status;
    const profile = this.profileFor(station);
    const now = this.now();
    const nowIso = now.toISOString();
    const { pairings, changed: slotsChanged } = this.followSlots(station, rt, snapshot);
    const siteUp =
      snapshot !== null && status !== undefined && status !== 'DOWN' && status !== 'STOPPED';
    const ctx: ExtractContext | null =
      snapshot === null
        ? null
        : { snapshot, pairings, profile, templates: templatesFor(station.templates), now };
    const format = this.formatOf(station, rt);
    if (ctx !== null) this.refreshLists(rt, ctx);

    let dirty = slotsChanged;
    // Only remembered once the site told the game: before, the profile is a guess.
    if (snapshot !== null && rt.profileId !== profile.id) {
      rt.profileId = profile.id;
      dirty = true;
    }
    const changed: Record<string, FieldValue> = {};
    const apiValues = new Map<string, string | null>();
    const apiChanged: Record<string, string | null> = {};
    const catalog = this.catalogFor(profile, station);
    // A new array when the station or the profile changes; labels follow the same inputs in
    // every language, so comparing the server's language is enough.
    if (catalog !== rt.catalog) {
      const key = JSON.stringify(catalog);
      if (rt.catalog !== null && key !== rt.catalogKey) this.emit('catalog', station.id);
      rt.catalog = catalog;
      rt.catalogKey = key;
    }
    for (const { id, slotId } of catalog) {
      const slot = slotId === null ? undefined : station.slots.find((s) => s.id === slotId);
      const last = rt.values.get(id) ?? null;
      const apiValue = ctx === null ? null : (rt.lists?.values.get(id) ?? extractValue(id, ctx));
      apiValues.set(id, apiValue);
      if (rt.apiValues.get(id) !== apiValue) apiChanged[id] = apiValue;
      const { value, needsInput } = resolveField({
        config: effectiveConfig(id, profile, station, format),
        apiAvailable:
          id === TIMER_FIELD
            ? snapshot !== null // counts on from the last known end time during an outage
            : siteUp && hasData(id, slotId, pairings),
        apiValue,
        last,
        answer: rt.answers.get(id),
        locked:
          slot !== undefined && (slot.locked || rt.slots.get(slot.id)?.awaitingChoice === true),
        now: nowIso,
      });
      if (!sameValue(last, value)) {
        rt.values.set(id, value);
        changed[id] = value;
        // The timer is recomputed from the snapshot: no need to save it every second.
        if (id !== TIMER_FIELD) dirty = true;
      }
      this.setPrompt(station.id, rt, needsInput, { kind: 'requiredField', fieldId: id });
    }
    rt.apiValues = apiValues; // fields gone from the catalogue go with the old map
    const ids = new Set(catalog.map((f) => f.id));
    for (const id of [...rt.values.keys()]) if (!ids.has(id)) rt.values.delete(id);
    for (const [key, prompt] of [...rt.prompts]) {
      if (prompt.kind === 'requiredField' && !ids.has(prompt.fieldId)) {
        this.closePrompt(station.id, rt, key);
      }
    }

    if (slotsChanged) this.emit('slots', station.id, slotStatuses(rt));
    if (Object.keys(changed).length > 0) this.emit('values', station.id, changed);
    if (Object.keys(apiChanged).length > 0) this.emit('apiValues', station.id, apiChanged);
    if (dirty) this.persist(station.id, rt);
  }

  /** Renders `list.*` again only for a new snapshot, templates, profile or language. */
  private refreshLists(rt: Runtime, ctx: ExtractContext): void {
    const { pairing, pairingBye, standing } = ctx.templates;
    const key = [ctx.snapshot, pairing, pairingBye, standing, ctx.profile, getLanguage()];
    if (rt.lists !== null && key.every((part, i) => part === rt.lists?.key[i])) return;
    const values = new Map<string, string | null>();
    for (const id of ['list.pairings', 'list.standings']) values.set(id, extractValue(id, ctx));
    rt.lists = { key, values };
  }

  /** Pairing followed by each slot, handling new rounds and changes of match. */
  private followSlots(
    station: Station,
    rt: Runtime,
    snapshot: TournamentSnapshot | null,
  ): { pairings: Map<string, Pairing | null>; changed: boolean } {
    const pairings = new Map<string, Pairing | null>();
    const round = snapshot?.round.number ?? null;
    const newRound = round !== null && rt.roundNumber !== null && round !== rt.roundNumber;
    if (round !== null) rt.roundNumber = round;
    let changed = rt.slotsTouched;
    rt.slotsTouched = false;

    for (const slot of station.slots) {
      const prev = rt.slots.get(slot.id);
      const next: SlotRuntime = prev
        ? { ...prev }
        : { pairingId: null, found: false, awaitingChoice: false };
      if (newRound && slot.onNewRound === 'prompt') next.awaitingChoice = true;
      // "À l'antenne" or waiting for a table: the slot keeps the match it shows.
      const frozen = slot.locked || next.awaitingChoice;
      const pairing = snapshot === null || frozen ? null : findSlotPairing(slot, snapshot);
      if (snapshot !== null && !frozen) next.found = pairing !== null;
      if (pairing !== null && pairing.id !== next.pairingId) {
        // Another match: what was kept or typed for the previous players no longer applies.
        if (next.pairingId !== null) this.forgetSlot(station.id, rt, slot.id);
        next.pairingId = pairing.id;
      }
      pairings.set(slot.id, pairing);
      if (prev === undefined || !sameSlot(prev, next)) changed = true;
      rt.slots.set(slot.id, next);
      this.setPrompt(station.id, rt, next.awaitingChoice, { kind: 'newRound', slotId: slot.id });
    }
    for (const id of [...rt.slots.keys()]) {
      if (!station.slots.some((s) => s.id === id)) {
        // A slot created later with the same id must not inherit the answers of this one.
        this.forgetSlot(station.id, rt, id);
        rt.slots.delete(id);
        this.closePrompt(station.id, rt, promptKey({ kind: 'newRound', slotId: id }));
        changed = true;
      }
    }
    return { pairings, changed };
  }

  private setPrompt(stationId: string, rt: Runtime, open: boolean, prompt: StationPrompt): void {
    const key = promptKey(prompt);
    if (!open) {
      this.closePrompt(stationId, rt, key);
    } else if (!rt.prompts.has(key)) {
      rt.prompts.set(key, prompt);
      this.emit('prompt', stationId, prompt);
    }
  }

  private closePrompt(stationId: string, rt: Runtime, key: string): void {
    const prompt = rt.prompts.get(key);
    if (prompt === undefined) return;
    rt.prompts.delete(key);
    this.emit('promptClosed', stationId, prompt);
  }

  /** Forgets the values, answers and field prompts of a slot (another match, slot removed). */
  private forgetSlot(stationId: string, rt: Runtime, slotId: string): void {
    const prefix = slotPrefix(slotId);
    for (const id of [...rt.values.keys()]) if (id.startsWith(prefix)) rt.values.delete(id);
    for (const id of [...rt.answers.keys()]) if (id.startsWith(prefix)) rt.answers.delete(id);
    for (const [key, prompt] of [...rt.prompts]) {
      if (prompt.kind === 'requiredField' && prompt.fieldId.startsWith(prefix)) {
        this.closePrompt(stationId, rt, key);
      }
    }
  }

  /** Tournament format (counter defaults depend on it), the last one known during an outage. */
  private formatOf(station: Station, rt: Runtime): string {
    const snapshot = this.deps.sources.getSnapshot(station.sourceId);
    return snapshot?.tournament.format ?? rt.values.get('tournament.format')?.text ?? '';
  }

  private profileFor(station: Station): GameProfile {
    return this.profileChoice(station).profile;
  }

  /**
   * Game profile of the station, and whether it is `known`: it comes from the site, the
   * Source settings or the last run (without snapshot, after a restart during an outage),
   * rather than being a guess.
   */
  private profileChoice(station: Station): { profile: GameProfile; known: boolean } {
    const snapshot = this.deps.sources.getSnapshot(station.sourceId);
    const forcedId = this.deps.sources.get(station.sourceId)?.profileId ?? AUTO_PROFILE;
    const lastId = this.runtime(station.id).profileId;
    const auto = forcedId === AUTO_PROFILE;
    const id = snapshot === null && auto && lastId !== null ? lastId : forcedId;
    return {
      profile: selectProfile(this.deps.profiles, snapshot?.tournament.game ?? '', id),
      known: snapshot !== null || !auto || lastId !== null,
    };
  }

  /** Field catalogue in `language`, rebuilt only when the station or profile changes. */
  private catalogFor(
    profile: GameProfile,
    station: Station,
    language: Language = getLanguage(),
  ): FieldInfo[] {
    let cached = this.catalogs.get(station);
    if (cached?.profile !== profile) {
      cached = { profile, byLanguage: new Map() };
      this.catalogs.set(station, cached);
    }
    let catalog = cached.byLanguage.get(language);
    if (catalog === undefined) {
      catalog = buildCatalog(profile, station, language);
      cached.byLanguage.set(language, catalog);
    }
    return catalog;
  }

  private runtime(stationId: string): Runtime {
    let rt = this.runtimes.get(stationId);
    if (rt === undefined) {
      const saved = this.deps.state.get(stationId);
      rt = {
        profileId: saved?.profileId ?? null,
        roundNumber: saved?.roundNumber ?? null,
        slots: new Map(
          Object.entries(saved?.slots ?? {}).map(([id, s]) => [id, { ...s, found: false }]),
        ),
        values: new Map(Object.entries(saved?.values ?? {})),
        apiValues: new Map(),
        answers: new Map(Object.entries(saved?.answers ?? {})),
        prompts: new Map(),
        lists: null,
        slotsTouched: false,
        catalog: null,
        catalogKey: '',
      };
      this.runtimes.set(stationId, rt);
    }
    return rt;
  }

  private persist(stationId: string, rt: Runtime): void {
    const state: StationState = {
      profileId: rt.profileId,
      roundNumber: rt.roundNumber,
      slots: Object.fromEntries(
        [...rt.slots].map(([id, { pairingId, awaitingChoice }]) => [
          id,
          { pairingId, awaitingChoice },
        ]),
      ),
      values: Object.fromEntries(rt.values),
      answers: Object.fromEntries(rt.answers),
    };
    this.deps.state.set(stationId, state);
  }

  // --- Helpers ---------------------------------------------------------------------------

  private async writeNewToken(stationId: string): Promise<string> {
    const token = randomToken();
    await this.deps.secrets.set(TOKEN_KEY(stationId), { token });
    return token;
  }

  private async replace(next: Station): Promise<Station> {
    const station = parse(stationSchema, next);
    await this.saveStations(this.stations.map((s) => (s.id === station.id ? station : s)));
    this.recompute(station);
    return station;
  }

  private async saveStations(stations: readonly Station[]): Promise<void> {
    await this.deps.config.saveStations(stations);
    this.emit('stations', this.stations);
  }

  private station(stationId: string): Station {
    return findByIdOrThrow(
      this.stations,
      stationId,
      () => new StationError(msg.stations.notFound(stationId), { code: NOT_FOUND }),
    );
  }

  /** Runtime of an existing station (throws for an unknown id). */
  private existingRuntime(stationId: string): Runtime {
    return this.runtime(this.station(stationId).id);
  }

  /**
   * `key` is a settings level: a field of the station (`checkField`) or a field without its
   * slot (`table`, `p1.name`, `p1.life`), inherited by every slot.
   */
  private checkFieldKey(stationId: string, key: string): Station {
    const station = this.station(stationId);
    const { profile, known: profileKnown } = this.profileChoice(station);
    const profiles = profileKnown ? [profile] : this.deps.profiles;
    const generic = { ...station, slots: [genericSlot] };
    const known = profiles.some((profile) =>
      isStationField(profile, generic, `${slotPrefix(GENERIC_SLOT)}${key}`),
    );
    return known ? station : this.checkField(stationId, key);
  }

  private checkField(stationId: string, fieldId: string): Station {
    const station = this.station(stationId);
    // Before the first answer of the site the game is unknown: any profile's field is accepted.
    const { profile, known } = this.profileChoice(station);
    const profiles = known ? [profile] : this.deps.profiles;
    if (!profiles.some((profile) => isStationField(profile, station, fieldId))) {
      throw new StationError(msg.stations.unknownField(fieldId), { code: NOT_FOUND });
    }
    return station;
  }
}

/**
 * A slot field has data only while the slot follows a match, and a player field only when
 * the match has that player (not the empty side of a bye).
 */
function hasData(
  id: string,
  slotId: string | null,
  pairings: Map<string, Pairing | null>,
): boolean {
  if (slotId === null) return true;
  const pairing = pairings.get(slotId) ?? null;
  const parsed = parseFieldId(id);
  return pairing !== null && (parsed?.kind !== 'player' || pairing[parsed.side] !== null);
}

const slotPrefix = (slotId: string) => `slot.${slotId}.`;

/** Stand-in slot used to check slot-less field keys against the catalogue. */
const GENERIC_SLOT = '_';
const genericSlot: Slot = {
  id: GENERIC_SLOT,
  label: '',
  target: { kind: 'featured', n: 1 },
  onNewRound: 'keep',
  locked: false,
};

function slotStatuses(rt: Runtime): SlotStatus[] {
  return [...rt.slots].map(([slotId, s]) => ({ slotId, ...s }));
}

function sameSlot(a: SlotRuntime, b: SlotRuntime): boolean {
  return (
    a.pairingId === b.pairingId && a.found === b.found && a.awaitingChoice === b.awaitingChoice
  );
}

/**
 * Settings with `key` replaced; `null` removes the key, and so does an empty patch, except
 * for a `raw:` field, whose (even empty) entry is what adds it to the station.
 */
function withField(
  fields: Station['fields'],
  key: string,
  patch: FieldConfigPatch | null,
): Station['fields'] {
  const { [key]: _removed, ...rest } = fields;
  const empty = patch !== null && Object.keys(patch).length === 0;
  if (patch === null || (empty && parseFieldId(key)?.kind !== 'raw')) return rest;
  return { ...rest, [key]: patch };
}

/** Templates with the given ones replaced; `null` goes back to the built-in template. */
function patchTemplates(
  templates: Station['templates'],
  patch: StationTemplatesPatch,
): Station['templates'] {
  const merged = { ...templates, ...withoutUndefined(patch) };
  return Object.fromEntries(Object.entries(merged).filter(([, text]) => text !== null));
}

/** Validation with the (localized) messages of the schema. */
function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  return parseOrThrow(schema, value, (detail) => new StationError(detail));
}

function sameValue(a: FieldValue | null, b: FieldValue): boolean {
  return a !== null && a.text === b.text && a.origin === b.origin && a.updatedAt === b.updatedAt;
}
