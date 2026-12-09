import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  sourceSchema,
  stationSchema,
  type FieldValue,
  type GameProfile,
  type Source,
  type SourceState,
  type SourceStatus,
  type StationPrompt,
  type TournamentSnapshot,
} from '@texte-distant/shared';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadProfiles } from '../profiles/loader.js';
import { normalizeGetpaird } from '../providers/getpaird/normalize.js';
import { loadFixture } from '../providers/getpaird/test-helpers.js';
import type { SourceManagerEvents } from '../sources/source-manager.js';
import { CONFIG_FILE, ConfigStore } from '../storage/config-store.js';
import { SecretStore } from '../storage/secret-store.js';
import { StateStore } from '../storage/state-store.js';
import {
  StationError,
  StationManager,
  type SlotStatus,
  type StationSources,
} from './station-manager.js';

const SOURCE_ID = 'src';
let fixture: TournamentSnapshot;
let profiles: GameProfile[];

beforeAll(async () => {
  fixture = normalizeGetpaird(loadFixture('round-active-life.json'), new Date());
  profiles = await loadProfiles();
});

/** Stand-in for the SourceManager: snapshots and states are pushed by the test. */
class FakeSources extends EventEmitter<SourceManagerEvents> implements StationSources {
  sources: Source[] = [sourceSchema.parse({ id: SOURCE_ID, name: 'Samedi', providerId: 'x' })];
  snapshot: TournamentSnapshot | null = null;
  status: SourceStatus = 'OK';

  get(sourceId: string) {
    return this.sources.find((s) => s.id === sourceId);
  }
  getSnapshot(sourceId: string) {
    return sourceId === SOURCE_ID ? this.snapshot : null;
  }
  getState(sourceId: string): SourceState | undefined {
    if (sourceId !== SOURCE_ID) return undefined;
    return {
      status: this.status,
      needsLogin: false,
      lastSuccessAt: null,
      lastError: null,
      latencyMs: null,
      consecutiveFailures: 0,
    };
  }
  push(snapshot: TournamentSnapshot) {
    this.snapshot = snapshot;
    this.emit('snapshot', SOURCE_ID, snapshot);
  }
  setStatus(status: SourceStatus) {
    this.status = status;
    this.emit('state', SOURCE_ID, this.getState(SOURCE_ID) as SourceState);
  }
}

/** Copy of the fixture changed by `edit`. */
function variant(edit: (s: TournamentSnapshot) => void): TournamentSnapshot {
  const copy = structuredClone(fixture);
  edit(copy);
  return copy;
}

/** The match of table 257 (featured slot 2). */
const table257 = (s: TournamentSnapshot) => {
  const pairing = s.pairings.find((p) => p.table === '257');
  if (pairing === undefined) throw new Error('no table 257');
  return pairing;
};

let dir: string;
let clock: Date;
let managers: StationManager[];

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'texte-distant-'));
  clock = new Date('2026-10-30T14:00:00Z');
  managers = [];
});
afterEach(async () => {
  await Promise.all(managers.map((m) => m.stop()));
  await rm(dir, { recursive: true, force: true });
});

async function setup(sources = new FakeSources()) {
  const secrets = await SecretStore.open(dir);
  const state = await StateStore.open(dir, { delayMs: 5_000 });
  const config = await ConfigStore.open(dir);
  if (config.sources.length === 0) await config.saveSources(sources.sources);
  const manager = new StationManager({
    config,
    secrets,
    state,
    sources,
    profiles,
    now: () => clock,
  });
  managers.push(manager);
  const changes: Record<string, FieldValue>[] = [];
  const prompts: StationPrompt[] = [];
  manager.on('values', (_id, values) => changes.push(values));
  manager.on('prompt', (_id, prompt) => prompts.push(prompt));
  return { manager, sources, secrets, state, config, changes, prompts };
}

/** Started manager with one station whose slot A follows featured slot 2 (table 257). */
async function running() {
  const ctx = await setup();
  const station = await ctx.manager.create({ name: 'Table stream', sourceId: SOURCE_ID });
  await ctx.manager.setSlot(station.id, { id: 'A', target: { kind: 'featured', n: 2 } });
  ctx.manager.start();
  ctx.sources.push(fixture);
  ctx.changes.length = 0;
  const value = (fieldId: string) => ctx.manager.values(station.id)[fieldId];
  return { ...ctx, id: station.id, value };
}

describe('StationManager — stations and storage', () => {
  it('creates, updates and removes a station, kept in config.json', async () => {
    const { manager } = await setup();
    const station = await manager.create({ name: 'Table stream', sourceId: SOURCE_ID });
    expect(station.id).toMatch(/^table-stream-[0-9a-f]{6}$/);
    expect(station.slots).toEqual([
      { id: 'A', label: '', target: { kind: 'featured', n: 1 }, onNewRound: 'keep', locked: false },
    ]);
    await manager.update(station.id, { name: 'Stream principal' });
    expect((await ConfigStore.open(dir)).stations.map((s) => s.name)).toEqual(['Stream principal']);
    expect(manager.find('stream principal').id).toBe(station.id);
    await manager.remove(station.id);
    expect((await ConfigStore.open(dir)).stations).toEqual([]);
    expect(() => manager.find(station.id)).toThrow(StationError);
  });

  it('changes only the line templates given, a null going back to the built-in one', async () => {
    const { manager } = await setup();
    const { id } = await manager.create({ name: 'Stream', sourceId: SOURCE_ID });
    await manager.update(id, { templates: { pairing: 'T{table}', standing: '{rank}' } });
    await manager.update(id, { templates: { pairingBye: '{name} bye' } });
    expect(manager.get(id)?.templates).toEqual({
      pairing: 'T{table}',
      pairingBye: '{name} bye',
      standing: '{rank}',
    });
    await manager.update(id, { templates: { pairing: null } });
    expect((await ConfigStore.open(dir)).stations[0]?.templates).toEqual({
      pairingBye: '{name} bye',
      standing: '{rank}',
    });
  });

  it('keeps the token encrypted, out of config.json, and deletes it with the station', async () => {
    const { manager, secrets } = await setup();
    const station = await manager.create({ name: 'Stream', sourceId: SOURCE_ID });
    const token = manager.token(station.id);
    expect(token).toMatch(/^[\w-]{32}$/);
    expect(await readFile(path.join(dir, CONFIG_FILE), 'utf8')).not.toContain(token);
    const renewed = await manager.regenerateToken(station.id);
    expect(renewed).not.toBe(token);
    expect(manager.token(station.id)).toBe(renewed);
    await manager.remove(station.id);
    expect(secrets.get(`station:${station.id}`)).toEqual({});
  });

  it('refuses to remove a Source used by a station, and an unknown Source', async () => {
    const { manager, config } = await setup();
    const { id } = await manager.create({ name: 'Stream', sourceId: SOURCE_ID });
    await expect(config.saveSources([])).rejects.toThrow(/Stream/);
    expect(config.sources).toHaveLength(1);
    await expect(manager.create({ name: 'X', sourceId: 'nope' })).rejects.toThrow(
      'Source introuvable',
    );
    await expect(manager.update(id, { sourceId: 'nope' })).rejects.toThrow('Source introuvable');
    expect(manager.stations).toHaveLength(1);
  });

  it('refuses invalid slots with a French message', async () => {
    const { manager } = await setup();
    const { id } = await manager.create({ name: 'Stream', sourceId: SOURCE_ID });
    await expect(
      manager.setSlot(id, { id: 'a b', target: { kind: 'table', table: '1' } }),
    ).rejects.toThrow(/Identifiant de slot invalide/);
    await expect(
      manager.setSlot(id, { id: 'B', target: { kind: 'table', table: ' ' } }),
    ).rejects.toThrow(/numéro de table/);
    await expect(manager.setSlot(id, { id: 'Z' })).rejects.toThrow('Slot introuvable');
    const slot = { id: 'A', target: { kind: 'featured', n: 1 } };
    expect(
      stationSchema.safeParse({ id: 'x', name: 'x', sourceId: 's', slots: [slot, slot] }).success,
    ).toBe(false);
  });

  it('adds slots, in lower case too, and removes them with their settings', async () => {
    const { manager } = await setup();
    const { id } = await manager.create({ name: 'Stream', sourceId: SOURCE_ID });
    await manager.setSlot(id, { id: 'b', target: { kind: 'table', table: '12' } });
    await manager.setFieldConfig(id, 'slot.B.p1.name', { mode: 'FORCED', manualValue: 'X' });
    expect(manager.catalog(id).some((f) => f.id === 'slot.B.p1.name')).toBe(true);
    const station = await manager.removeSlot(id, 'b');
    expect(station.slots.map((s) => s.id)).toEqual(['A']);
    expect(station.fields).toEqual({});
  });
});

describe('StationManager — live values', () => {
  it('emits every value once, then only what changes', async () => {
    const { manager, sources, changes, value, id } = await running();
    expect(value('slot.A.p1.name')).toMatchObject({ text: 'Denis Moreau', origin: 'api' });
    expect(value('slot.A.p1.life')).toMatchObject({ text: '20', origin: 'api' });
    expect(value('round.timer')?.text).toBe('07:48');
    expect(manager.slotStatus(id)).toEqual([
      { slotId: 'A', pairingId: table257(fixture).id, found: true, awaitingChoice: false },
    ]);

    sources.push(fixture);
    expect(changes).toEqual([]);

    sources.push(variant((s) => (table257(s).p1.counters['life'] = 17)));
    expect(changes).toHaveLength(1);
    expect(Object.keys(changes[0] ?? {})).toEqual(['slot.A.p1.life']);
    expect(value('slot.A.p1.life')?.text).toBe('17');
  });

  it('emits the site values that change, for the dock', async () => {
    const { manager, sources, id } = await running();
    const apiChanges: Record<string, string | null>[] = [];
    manager.on('apiValues', (_id, values) => apiChanges.push(values));
    expect(manager.apiValues(id)['slot.A.p1.name']).toBe('Denis Moreau');

    await manager.setManualValue(id, 'slot.A.p1.name', 'Denis M.');
    sources.push(variant((s) => (table257(s).p1.name = 'Denis Moreau-Durand')));
    // Shown by hand, but the site value still moves (with the lists naming the player).
    expect(apiChanges).toHaveLength(1);
    expect(Object.keys(apiChanges[0] ?? {}).sort()).toEqual(['list.pairings', 'slot.A.p1.name']);
    expect(apiChanges[0]?.['slot.A.p1.name']).toBe('Denis Moreau-Durand');
  });

  it('changes only the settings given, a null removing one', async () => {
    const { manager, id } = await running();
    await manager.setManualValue(id, 'slot.A.p1.name', 'X');
    await manager.setFieldConfig(id, 'slot.A.p1.name', { mode: 'DEFAULT', defaultValue: 'TBD' });
    let station = await manager.setFieldConfig(id, 'slot.A.p1.name', { mode: 'API' });
    expect(station.fields['slot.A.p1.name']).toEqual({
      override: 'X',
      mode: 'API',
      defaultValue: 'TBD',
    });
    station = await manager.setFieldConfig(id, 'slot.A.p1.name', {
      defaultValue: null,
      override: null,
    });
    expect(station.fields['slot.A.p1.name']).toEqual({ mode: 'API' });
    station = await manager.setFieldConfig(id, 'slot.A.p1.name', null);
    expect(station.fields).toEqual({});
  });

  it('only updates the timer when a second goes by', async () => {
    const { sources, changes } = await running();
    clock = new Date(clock.getTime() + 1_000);
    sources.emit('timer', SOURCE_ID, { remainingSec: 467, text: '07:47', paused: false });
    expect(changes).toEqual([{ 'round.timer': expect.objectContaining({ text: '07:47' }) }]);
  });

  it('forces a value typed by hand, and ↺ goes back to the site', async () => {
    const { manager, sources, value, id } = await running();
    await manager.setManualValue(id, 'slot.A.p1.name', 'Denis M.');
    sources.push(variant((s) => (table257(s).p1.name = 'Denis Moreau-Durand')));
    expect(value('slot.A.p1.name')).toMatchObject({ text: 'Denis M.', origin: 'manual' });

    const station = await manager.resetField(id, 'slot.A.p1.name');
    expect(station.fields).toEqual({});
    expect(value('slot.A.p1.name')).toMatchObject({ text: 'Denis Moreau-Durand', origin: 'api' });
    await expect(manager.setManualValue(id, 'slot.B.p1.name', 'x')).rejects.toThrow(
      'Champ inconnu',
    );
  });

  it('↺ restores the mode configured before the manual edit', async () => {
    const { manager, id } = await running();
    await manager.setFieldConfig(id, 'tournament.name', { mode: 'DEFAULT', defaultValue: 'Open' });
    await manager.setManualValue(id, 'tournament.name', 'Finale');
    await manager.setManualValue(id, 'tournament.name', 'Finale !');
    const station = await manager.resetField(id, 'tournament.name');
    expect(station.fields['tournament.name']).toEqual({ mode: 'DEFAULT', defaultValue: 'Open' });
  });

  it('switches everything to manual during a long outage', async () => {
    const { manager, sources, value, id } = await running();
    await manager.allManual(id);
    sources.push(variant((s) => (table257(s).p1.counters['life'] = 3)));
    expect(value('slot.A.p1.life')).toMatchObject({ text: '20', origin: 'manual' });
    expect(value('round.label')).toMatchObject({ text: 'Round 2', origin: 'manual' });
    await manager.resetField(id, 'slot.A.p1.life');
    expect(value('slot.A.p1.life')).toMatchObject({ text: '3', origin: 'api' });
  });

  it('freezes a slot "à l\'antenne" and resumes when unlocked', async () => {
    const { manager, sources, value, id } = await running();
    await manager.setLocked(id, 'A', true);
    sources.push(variant((s) => (table257(s).p1.counters['life'] = 12)));
    expect(value('slot.A.p1.life')).toMatchObject({ text: '20', origin: 'locked' });
    expect(value('round.label')?.origin).toBe('api'); // global fields are not locked
    await manager.setLocked(id, 'A', false);
    expect(value('slot.A.p1.life')).toMatchObject({ text: '12', origin: 'api' });
  });

  it('keeps the match of a slot "à l\'antenne" even when its featured slot moves', async () => {
    const { manager, sources, value, id } = await running();
    await manager.setLocked(id, 'A', true);
    const moved = variant((s) => {
      const other = s.pairings.find((p) => p.table === '255');
      if (other) s.featured[2] = other.id;
    });
    sources.push(moved);
    expect(value('slot.A.p1.name')).toMatchObject({ text: 'Denis Moreau', origin: 'locked' });
    expect(manager.slotStatus(id)[0]?.pairingId).toBe(table257(fixture).id);
    await manager.setLocked(id, 'A', false);
    expect(value('slot.A.p1.name')).toMatchObject({ text: 'alicedupont', origin: 'api' });
  });

  it('leaves the timer, the lists and empty values out of "tout passer en manuel"', async () => {
    const { manager, id } = await running();
    const station = await manager.allManual(id);
    expect(station.fields['round.timer']).toBeUndefined();
    expect(station.fields['list.pairings']).toBeUndefined();
    expect(station.fields['slot.A.p1.archetype']).toBeUndefined(); // empty in the fixture
    expect(station.fields['slot.A.p1.name']?.override).toBe('Denis Moreau');
  });

  it('only accepts known field keys, and typed values on full field ids', async () => {
    const { manager, id } = await running();
    await manager.setFieldConfig(id, 'p1.name', { mode: 'DEFAULT', defaultValue: 'Joueur' });
    await manager.setFieldConfig(id, 'p1.life', { fallback: 'EMPTY' });
    await manager.setFieldConfig(id, 'table', { mode: 'API' });
    await expect(manager.setFieldConfig(id, 'p1.nope', {})).rejects.toThrow('Champ inconnu');
    await expect(manager.setFieldConfig(id, 'slot.Z.p1.name', {})).rejects.toThrow('Champ inconnu');
    await expect(manager.setFieldConfig(id, 'p1.name', { override: 'X' })).rejects.toThrow(
      'champ précis',
    );
  });

  it('starts afresh when the station moves to another Source', async () => {
    const { manager, config, value, id } = await running();
    const other = sourceSchema.parse({ id: 'other', name: 'Dimanche', providerId: 'x' });
    await config.saveSources([...config.sources, other]);
    const announced: string[] = [];
    manager.on('catalog', (stationId) => announced.push(stationId));
    await manager.update(id, { sourceId: 'other' });
    expect(value('slot.A.p1.name')).toMatchObject({ text: 'Joueur 1', origin: 'default' });
    // Game not known yet on the new Source: the field list of the Magic profile is gone.
    expect(announced).toEqual([id]);
    expect(manager.slotStatus(id)).toEqual([
      { slotId: 'A', pairingId: null, found: false, awaitingChoice: false },
    ]);
  });

  it('adds a raw field to the station', async () => {
    const { manager, value, id } = await running();
    await manager.setFieldConfig(id, 'raw:round.timer_minutes', {});
    expect(manager.catalog(id).some((f) => f.id === 'raw:round.timer_minutes')).toBe(true);
    expect(value('raw:round.timer_minutes')).toMatchObject({ text: '50', origin: 'api' });
  });

  it('accepts the counters of any profile before the game is known', async () => {
    const { manager } = await setup();
    const { id } = await manager.create({ name: 'Stream', sourceId: SOURCE_ID });
    await manager.setManualValue(id, 'slot.A.p1.life', '20');
    await expect(manager.setManualValue(id, 'slot.A.p1.nope', 'x')).rejects.toThrow(
      'Champ inconnu',
    );
  });

  it('never gives an empty token', async () => {
    const { manager, secrets } = await setup();
    const { id } = await manager.create({ name: 'Stream', sourceId: SOURCE_ID });
    await secrets.delete(`station:${id}`);
    expect(() => manager.token(id)).toThrow(StationError);
  });

  it('applies the fallbacks while the Source is down, then the site again', async () => {
    const { sources, value } = await running();
    sources.setStatus('DOWN');
    expect(value('slot.A.p1.name')).toMatchObject({ text: 'Denis Moreau', origin: 'last_known' });
    expect(value('round.timer')).toMatchObject({ text: '07:48', origin: 'api' }); // keeps counting
    sources.setStatus('DEGRADED');
    expect(value('slot.A.p1.name')?.origin).toBe('api');
  });

  it('warns about a target missing from the round, keeping the last values', async () => {
    const { manager, sources, value, id } = await running();
    sources.push(variant((s) => (s.featured[2] = null)));
    expect(manager.slotStatus(id)[0]).toMatchObject({ found: false });
    expect(value('slot.A.p1.name')).toMatchObject({ text: 'Denis Moreau', origin: 'last_known' });
    // No match, no players: the required archetypes are not asked for.
    expect(manager.prompts(id)).toEqual([]);
  });
});

describe('StationManager — new rounds and prompts', () => {
  /** Round 3: table 257 (still featured slot 2) now hosts another match. */
  const round3 = () =>
    variant((s) => {
      s.round.number = 3;
      const pairing = table257(s);
      pairing.id = 'r3-257';
      s.featured[2] = pairing.id;
      pairing.p1 = { ...pairing.p1, name: 'Nouveau joueur', counters: { life: 20 } };
    });

  it('keeps the same table at a new round ("keep")', async () => {
    const { manager, sources, value, id } = await running();
    await manager.setSlot(id, { id: 'A', target: { kind: 'table', table: '257' } });
    sources.push(round3());
    expect(value('slot.A.p1.name')).toMatchObject({ text: 'Nouveau joueur', origin: 'api' });
  });

  it('freezes the slot and asks for the table at a new round ("prompt")', async () => {
    const { manager, sources, value, prompts, id } = await running();
    await manager.setSlot(id, {
      id: 'A',
      target: { kind: 'table', table: '257' },
      onNewRound: 'prompt',
    });
    sources.push(round3());
    expect(prompts).toContainEqual({ kind: 'newRound', slotId: 'A' });
    expect(value('slot.A.p1.name')).toMatchObject({ text: 'Denis Moreau', origin: 'locked' });
    expect(manager.slotStatus(id)[0]?.awaitingChoice).toBe(true);

    const slotEvents: SlotStatus[][] = [];
    manager.on('slots', (_id, slots) => slotEvents.push(slots));
    await manager.setSlot(id, { id: 'A', target: { kind: 'table', table: '257' } });
    expect(manager.prompts(id)).not.toContainEqual({ kind: 'newRound', slotId: 'A' });
    expect(slotEvents.at(-1)?.[0]).toMatchObject({ slotId: 'A', awaitingChoice: false });
    expect(value('slot.A.p1.name')).toMatchObject({ text: 'Nouveau joueur', origin: 'api' });
  });

  it('asks once for a required archetype, and forgets the answer with the match', async () => {
    const { manager, sources, value, prompts, id } = await running();
    const archetype = { kind: 'requiredField', fieldId: 'slot.A.p1.archetype' } as const;
    sources.push(fixture);
    sources.push(variant((s) => (table257(s).p1.counters['life'] = 18)));
    expect(
      prompts.filter((p) => p.kind === 'requiredField' && p.fieldId === archetype.fieldId),
    ).toHaveLength(1);

    manager.answerPrompt(id, 'slot.A.p1.archetype', 'Burn');
    expect(value('slot.A.p1.archetype')).toMatchObject({ text: 'Burn', origin: 'manual' });
    expect(manager.prompts(id)).not.toContainEqual(archetype);

    sources.push(round3()); // featured 2 now shows another match
    expect(value('slot.A.p1.archetype')?.text).toBe('');
    expect(manager.prompts(id)).toContainEqual(archetype);
  });

  it('announces closed prompts, and asks again for a new match left unanswered', async () => {
    const { manager, sources, prompts, id } = await running();
    const archetype = { kind: 'requiredField', fieldId: 'slot.A.p1.archetype' } as const;
    const closed: unknown[] = [];
    manager.on('promptClosed', (_id, prompt) => closed.push(prompt));
    prompts.length = 0;

    sources.push(round3()); // another match, the prompt was never answered
    expect(closed).toContainEqual(archetype);
    expect(prompts).toContainEqual(archetype);

    closed.length = 0;
    manager.answerPrompt(id, 'slot.A.p1.archetype', 'Burn');
    expect(closed).toEqual([archetype]);
  });

  it('forgets the answers of a removed slot', async () => {
    const { manager, value, id } = await running();
    manager.answerPrompt(id, 'slot.A.p1.archetype', 'Burn');
    await manager.removeSlot(id, 'A');
    await manager.setSlot(id, { id: 'A', target: { kind: 'featured', n: 2 } });
    expect(value('slot.A.p1.archetype')?.text).toBe('');
    expect(manager.prompts(id)).toContainEqual({
      kind: 'requiredField',
      fieldId: 'slot.A.p1.archetype',
    });
  });
});

describe('StationManager — field list', () => {
  it('announces a new field list when the game profile changes', async () => {
    const { manager, sources } = await setup();
    const station = await manager.create({ name: 'Table stream', sourceId: SOURCE_ID });
    const announced: string[] = [];
    manager.on('catalog', (id) => announced.push(id));
    manager.start();
    expect(manager.profile(station.id).id).toBe('generic');
    expect(manager.catalog(station.id).some((f) => f.id.endsWith('.life'))).toBe(false);

    sources.push(fixture); // Magic: the profile with life and poison
    expect(announced).toEqual([station.id]);
    expect(manager.catalog(station.id, 'en').find((f) => f.id === 'slot.A.p1.life')?.label).toBe(
      'Slot A · player 1 · life',
    );
    sources.push(fixture);
    expect(announced).toEqual([station.id]);
  });
});

describe('StationManager — last values after a restart', () => {
  it('shows the saved values when the server restarts during an outage', async () => {
    const first = await running();
    await first.manager.stop();

    const sources = new FakeSources();
    sources.status = 'DOWN';
    const { manager } = await setup(sources);
    manager.start();
    const values = manager.values(first.id);
    expect(values['slot.A.p1.name']).toMatchObject({ text: 'Denis Moreau', origin: 'last_known' });
    expect(values['slot.A.p2.life']).toMatchObject({ text: '14', origin: 'last_known' });
    expect(manager.profile(first.id).id).toBe('mtg');
  });
});
