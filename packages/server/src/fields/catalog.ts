import {
  getLanguage,
  localize,
  messagesFor,
  GLOBAL_FIELDS,
  MATCH_FIELDS,
  PLAYER_FIELDS,
  PLAYERS,
  RAW_PREFIX,
  type FieldInfo,
  type GameProfile,
  type Language,
  type PlayerSide,
  type Station,
} from '@texte-distant/shared';

/** A field id taken apart. */
export type ParsedFieldId =
  | { kind: 'global'; id: string }
  | { kind: 'raw'; path: string }
  /** `rest`: the id without its slot (`table`, `p1.name`), used for inherited settings. */
  | { kind: 'match'; slotId: string; rest: string; field: string }
  | { kind: 'player'; slotId: string; rest: string; side: PlayerSide; field: string };

export function parseFieldId(id: string): ParsedFieldId | null {
  if (id.startsWith(RAW_PREFIX)) {
    const rawPath = id.slice(RAW_PREFIX.length).trim();
    return rawPath === '' ? null : { kind: 'raw', path: rawPath };
  }
  if ((GLOBAL_FIELDS as readonly string[]).includes(id)) return { kind: 'global', id };
  const parts = id.split('.');
  if (parts[0] !== 'slot' || parts[1] === undefined || parts[1] === '') return null;
  const slotId = parts[1];
  const rest = parts.slice(2).join('.');
  if (parts.length === 3 && parts[2] !== undefined) {
    return { kind: 'match', slotId, rest, field: parts[2] };
  }
  const side = parts[2];
  if (parts.length === 4 && (side === 'p1' || side === 'p2') && parts[3]) {
    return { kind: 'player', slotId, rest, side, field: parts[3] };
  }
  return null;
}

/**
 * Fields of a station with this profile: global fields, the fields of each slot with the
 * profile's counters, and the `raw:` fields the station configured. Labels in `language`.
 */
export function buildCatalog(
  profile: GameProfile,
  station: Station,
  language: Language = getLanguage(),
): FieldInfo[] {
  const msg = messagesFor(language);
  const catalog: FieldInfo[] = GLOBAL_FIELDS.map((id) => ({
    id,
    label: msg.fields.global[id] ?? id,
    slotId: null,
  }));
  for (const slot of station.slots) {
    const prefix = msg.fields.slot(slot.id, slot.label);
    for (const field of MATCH_FIELDS) {
      catalog.push({
        id: `slot.${slot.id}.${field}`,
        label: `${prefix} · ${msg.fields.match[field] ?? field}`,
        slotId: slot.id,
      });
    }
    for (const side of PLAYERS) {
      const player = `${prefix} · ${msg.fields.player(side)}`;
      for (const field of PLAYER_FIELDS) {
        catalog.push({
          id: `slot.${slot.id}.${side}.${field}`,
          label: `${player} · ${msg.fields.playerField[field] ?? field}`,
          slotId: slot.id,
        });
      }
      for (const counter of profile.playerCounters) {
        catalog.push({
          id: `slot.${slot.id}.${side}.${counter.key}`,
          label: `${player} · ${localize(counter.label, language)}`,
          slotId: slot.id,
        });
      }
    }
  }
  for (const id of Object.keys(station.fields)) {
    const parsed = parseFieldId(id);
    if (parsed?.kind === 'raw')
      catalog.push({ id, label: msg.fields.raw(parsed.path), slotId: null });
  }
  return catalog;
}

/** `true` when `id` names a field of the station (catalogue or any `raw:` path). */
export function isStationField(profile: GameProfile, station: Station, id: string): boolean {
  return (
    parseFieldId(id)?.kind === 'raw' || buildCatalog(profile, station).some((f) => f.id === id)
  );
}
