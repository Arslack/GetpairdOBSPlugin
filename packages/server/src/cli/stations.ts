import {
  AUTO_PROFILE,
  localize,
  msg,
  RAW_PREFIX,
  type FeaturedSlot,
  type GameProfile,
  type Slot,
} from '@texte-distant/shared';
import type { SourceManager } from '../sources/source-manager.js';
import { StationError, type StationManager } from '../stations/station-manager.js';

const t = msg.cli;

export interface StationCliContext {
  sources: SourceManager;
  stations: StationManager;
  profiles: readonly GameProfile[];
}

/** Commands handled by `runStationCommand`. */
export const STATION_COMMANDS: ReadonlySet<string> = new Set([
  'profiles',
  'profile',
  'stations',
  'station',
  'slot',
  'field',
  'manual',
  'fields',
]);

/** Station, slot, field and profile commands; `null` when `args` is not one of them. */
export async function runStationCommand(
  args: readonly string[],
  ctx: StationCliContext,
): Promise<number | null> {
  const { sources, stations, profiles } = ctx;
  const [command, sub, a, b, c, ...more] = args;

  switch (command) {
    case 'profiles':
      console.log(
        t.profiles(profiles.map((p) => `${p.id} (${localize(p.displayName)})`).join(', ')),
      );
      return 0;

    case 'profile': {
      if (sub === undefined || a === undefined) return null;
      if (a !== AUTO_PROFILE && !profiles.some((p) => p.id === a)) {
        throw new StationError(msg.profiles.unknown(a));
      }
      const source = sources.find(sub);
      await sources.update(source.id, { profileId: a });
      console.log(t.profileSet(source.name, a));
      return 0;
    }

    case 'stations':
      for (const s of stations.stations) {
        const source = sources.get(s.sourceId)?.name ?? s.sourceId;
        console.log(t.station(s.name, s.id, source));
        for (const slot of s.slots) console.log(slotLine(slot));
      }
      if (stations.stations.length === 0) console.log(t.noStations);
      return 0;

    case 'station':
      if (sub === 'add' && a !== undefined && b !== undefined) {
        const station = await stations.create({ name: a, sourceId: sources.find(b).id });
        console.log(t.stationCreated(station.name, station.id));
        return 0;
      }
      if (sub === 'remove' && a !== undefined) {
        await stations.remove(stations.find(a).id);
        console.log(t.stationRemoved);
        return 0;
      }
      if (sub === 'token' && a !== undefined) {
        const { id } = stations.find(a);
        const token = b === '--new' ? await stations.regenerateToken(id) : stations.token(id);
        console.log(t.token(token));
        return 0;
      }
      return null;

    case 'slot': {
      if (a === undefined || b === undefined) return null;
      const { id } = stations.find(a);
      if (sub === 'set' && c !== undefined) {
        const [value, flag] = more;
        if (value === undefined) return null;
        const target: Slot['target'] =
          c === 'featured'
            ? { kind: 'featured', n: Number(value) as FeaturedSlot }
            : { kind: 'table', table: value };
        const onNewRound = flag === '--prompt' ? 'prompt' : flag === '--keep' ? 'keep' : undefined;
        await stations.setSlot(id, { id: b, target, ...(onNewRound ? { onNewRound } : {}) });
      } else if (sub === 'remove') {
        await stations.removeSlot(id, b);
      } else if (sub === 'lock' || sub === 'unlock') {
        await stations.setLocked(id, b, sub === 'lock');
      } else {
        return null;
      }
      console.log(t.done);
      return 0;
    }

    case 'field': {
      if (a === undefined || b === undefined) return null;
      const { id } = stations.find(a);
      if (sub === 'set' && c !== undefined) await stations.setManualValue(id, b, c);
      else if (sub === 'reset') await stations.resetField(id, b);
      else if (sub === 'answer' && c !== undefined) stations.answerPrompt(id, b, c);
      else if (sub === 'add' && b.startsWith(RAW_PREFIX)) await stations.setFieldConfig(id, b, {});
      else return null;
      console.log(t.done);
      return 0;
    }

    case 'manual':
      if (sub === undefined) return null;
      await stations.allManual(stations.find(sub).id);
      console.log(t.done);
      return 0;

    case 'fields':
      if (sub === undefined) return null;
      await watchFields(ctx, stations.find(sub).id);
      return 0;
  }
  return null;
}

function slotLine(slot: Slot): string {
  const target =
    slot.target.kind === 'featured' ? t.featured(slot.target.n) : t.table(slot.target.table);
  const flags =
    (slot.locked ? t.lockedFlag : '') + (slot.onNewRound === 'prompt' ? t.promptFlag : '');
  return t.slotLine(slot.id, target, flags);
}

/** Polls the Source and redraws the table of values at most once a second. */
async function watchFields({ sources, stations }: StationCliContext, stationId: string) {
  const station = stations.find(stationId);
  const sourceName = sources.get(station.sourceId)?.name ?? '';
  let timer: NodeJS.Timeout | null = null;
  const draw = () => {
    timer = null;
    const values = stations.values(stationId);
    const state = sources.getState(station.sourceId);
    const lines = [t.header(station.name, sourceName, state?.status ?? '—'), ''];
    for (const field of stations.catalog(stationId)) {
      const value = values[field.id];
      const rows = value?.text.split('\n') ?? [''];
      const text = rows.length > 1 ? t.lines(rows.length) : (rows[0] ?? '');
      const shown = text.length > 40 ? `${text.slice(0, 39)}…` : text;
      lines.push(`${field.id.padEnd(26)} ${shown.padEnd(40)} ${value?.origin ?? ''}`);
    }
    for (const status of stations.slotStatus(stationId)) {
      if (!status.found) lines.push(`slot ${status.slotId}${t.notFound}`);
    }
    for (const prompt of stations.prompts(stationId)) {
      lines.push(
        prompt.kind === 'newRound' ? t.awaiting(prompt.slotId) : t.required(prompt.fieldId),
      );
    }
    console.clear();
    console.log(lines.join('\n'));
  };
  const schedule = () => {
    timer ??= setTimeout(draw, 1_000);
  };
  stations.on('values', schedule);
  stations.on('slots', schedule);
  stations.on('prompt', schedule);
  stations.on('promptClosed', schedule);
  sources.on('state', schedule);

  sources.start();
  stations.start();
  draw();
  await new Promise<void>((done) => process.once('SIGINT', done));
  if (timer !== null) clearTimeout(timer);
  await stations.stop();
  await sources.stop();
}
