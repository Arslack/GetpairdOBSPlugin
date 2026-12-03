import * as z from 'zod';

/**
 * Fields and their settings (PLAN.md §11.2 and §12). Field ids are relative to a station:
 * `tournament.name`, `round.timer`, `list.pairings`, `raw:<json.path>`,
 * `slot.<S>.table`, `slot.<S>.p1.name`, `slot.<S>.p2.life`…
 */

export const FIELD_MODES = ['API', 'FORCED', 'REQUIRED', 'DEFAULT'] as const;
export type FieldMode = (typeof FIELD_MODES)[number];

export const FALLBACKS = ['KEEP_LAST', 'DEFAULT', 'EMPTY'] as const;
export type Fallback = (typeof FALLBACKS)[number];

export const fieldConfigSchema = z.object({
  mode: z.enum(FIELD_MODES),
  manualValue: z.string(),
  defaultValue: z.string(),
  fallback: z.enum(FALLBACKS),
});
export type FieldConfig = z.output<typeof fieldConfigSchema>;

/**
 * One level of settings (profile preset, station, slot): only what it changes.
 * `override`: value typed in the dock, shown as `FORCED` on top of the settings, which stay
 * untouched; the ↺ button simply removes it.
 */
export const fieldConfigPatchSchema = fieldConfigSchema.partial().extend({
  override: z.string().optional(),
});
export type FieldConfigPatch = z.output<typeof fieldConfigPatchSchema>;

/**
 * Change of one level of settings (`PATCH …/fields/:field`): the keys given replace the stored
 * ones, `null` removes a key, the others are kept.
 */
export const fieldConfigChangeSchema = z.object({
  mode: fieldConfigSchema.shape.mode.nullable().optional(),
  manualValue: fieldConfigSchema.shape.manualValue.nullable().optional(),
  defaultValue: fieldConfigSchema.shape.defaultValue.nullable().optional(),
  fallback: fieldConfigSchema.shape.fallback.nullable().optional(),
  override: z.string().nullable().optional(),
});
export type FieldConfigChange = z.output<typeof fieldConfigChangeSchema>;

export const DEFAULT_FIELD_CONFIG: FieldConfig = {
  mode: 'API',
  manualValue: '',
  defaultValue: '',
  fallback: 'KEEP_LAST',
};

/** Where a displayed value comes from. */
export const FIELD_ORIGINS = ['api', 'manual', 'default', 'last_known', 'locked', 'empty'] as const;
export type FieldOrigin = (typeof FIELD_ORIGINS)[number];

export const fieldValueSchema = z.object({
  text: z.string(),
  origin: z.enum(FIELD_ORIGINS),
  /** ISO date at which this text (with this origin) was first displayed. */
  updatedAt: z.string(),
});
export type FieldValue = z.output<typeof fieldValueSchema>;

export const GLOBAL_FIELDS = [
  'tournament.name',
  'tournament.game',
  'tournament.format',
  'tournament.status',
  'tournament.twitch_channel',
  'round.number',
  'round.label',
  'round.status',
  'round.timer',
  'list.pairings',
  'list.standings',
] as const;
export type GlobalField = (typeof GLOBAL_FIELDS)[number];

/** Fields of the followed match: `slot.<S>.<field>`. */
export const MATCH_FIELDS = ['table', 'score', 'draws', 'status', 'bye'] as const;
export type MatchField = (typeof MATCH_FIELDS)[number];

export const PLAYERS = ['p1', 'p2'] as const;
export type PlayerSide = (typeof PLAYERS)[number];

/** Fields of each player: `slot.<S>.p1.<field>`; game counters (life…) come from the profile. */
export const PLAYER_FIELDS = ['name', 'username', 'score', 'record', 'archetype'] as const;
export type PlayerField = (typeof PLAYER_FIELDS)[number];

export const RAW_PREFIX = 'raw:';

/** Entry of the field catalogue of a station (drop-down list of the OBS plugin, dock). */
export interface FieldInfo {
  id: string;
  label: string;
  /** Slot the field belongs to, `null` for global fields. */
  slotId: string | null;
}

/** Something the operator has to answer in the dock. */
export type StationPrompt =
  { kind: 'requiredField'; fieldId: string } | { kind: 'newRound'; slotId: string };

/** Identity of a prompt (`field:<id>`, `round:<slot>`): one open prompt per key. */
export function promptKey(prompt: StationPrompt): string {
  return prompt.kind === 'requiredField' ? `field:${prompt.fieldId}` : `round:${prompt.slotId}`;
}
