import * as z from 'zod';
import { fieldConfigPatchSchema, PLAYER_FIELDS, type FieldConfigPatch } from './fields.js';
import { localize, localizedTextSchema, messagesFor, msg, type Language } from './i18n/index.js';

/** Game profiles (`profiles/*.json`, PLAN.md §10). */

const defaultValue = z.union([z.number(), z.string()]).transform(String);

export const playerCounterSchema = z.object({
  /** Field name: `slot.<S>.p1.<key>`. */
  key: z
    .string()
    .regex(/^[a-z][a-z0-9_]*$/, { error: () => msg.profiles.invalidCounterKey })
    .refine((key) => !(PLAYER_FIELDS as readonly string[]).includes(key), {
      error: () => msg.profiles.reservedCounterKey,
    }),
  /** Label in the field catalogue: one text, or one per language. */
  label: localizedTextSchema,
  type: z.enum(['number', 'text']).default('number'),
  /** Name of the counter in the snapshot (`MatchPlayer.counters`). */
  source: z.string().min(1),
  default: defaultValue.default(''),
  /** Default per tournament format, compared exactly (case-insensitive). */
  defaultByFormat: z.record(z.string(), defaultValue).default({}),
});
export type PlayerCounter = z.output<typeof playerCounterSchema>;

/** A field setting of a profile: like a station setting, with translatable values. */
export const fieldPresetSchema = fieldConfigPatchSchema.extend({
  manualValue: localizedTextSchema.optional(),
  defaultValue: localizedTextSchema.optional(),
});
export type FieldPreset = z.output<typeof fieldPresetSchema>;

export const gameProfileSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, { error: () => msg.profiles.invalidId }),
  displayName: localizedTextSchema,
  /** Values of `tournament.game` selecting this profile (case-insensitive). */
  match: z.object({ game: z.array(z.string()).default([]) }).prefault({}),
  playerCounters: z.array(playerCounterSchema).default([]),
  /** Settings keyed by field id without slot (`p1.name`, `round.timer`…). */
  fieldPresets: z.record(z.string(), fieldPresetSchema).default({}),
});
export type GameProfile = z.output<typeof gameProfileSchema>;

export const GENERIC_PROFILE_ID = 'generic';
export const AUTO_PROFILE = 'auto';

/** Used when no `generic.json` is available: common fields only. */
export const BUILTIN_GENERIC_PROFILE: GameProfile = {
  id: GENERIC_PROFILE_ID,
  displayName: {
    fr: messagesFor('fr').profiles.genericName,
    en: messagesFor('en').profiles.genericName,
  },
  match: { game: [] },
  playerCounters: [],
  fieldPresets: {},
};

const normalize = (text: string): string => text.trim().toLowerCase();

/** Forced profile if it exists, else the one matching `game`, else the generic one. */
export function selectProfile(
  profiles: readonly GameProfile[],
  game: string,
  forcedId: string = AUTO_PROFILE,
): GameProfile {
  const forced = profiles.find((p) => p.id === forcedId);
  if (forced !== undefined) return forced;
  const wanted = normalize(game);
  return (
    (wanted === ''
      ? undefined
      : profiles.find((p) => p.match.game.some((g) => normalize(g) === wanted))) ??
    profiles.find((p) => p.id === GENERIC_PROFILE_ID) ??
    BUILTIN_GENERIC_PROFILE
  );
}

/** Default value of a counter for a tournament format (exact, case-insensitive match). */
export function counterDefault(counter: PlayerCounter, format: string): string {
  const wanted = normalize(format);
  for (const [key, value] of Object.entries(counter.defaultByFormat)) {
    if (normalize(key) === wanted) return value;
  }
  return counter.default;
}

/** Counter of `profile` exposed as player field `key`, if any. */
export function findCounter(profile: GameProfile, key: string): PlayerCounter | undefined {
  return profile.playerCounters.find((c) => c.key === key);
}

/** A profile preset with its translatable values in `language` (current by default). */
export function localizePreset(preset: FieldPreset, language?: Language): FieldConfigPatch;
export function localizePreset(
  preset: FieldPreset | undefined,
  language?: Language,
): FieldConfigPatch | undefined;
export function localizePreset(
  preset: FieldPreset | undefined,
  language?: Language,
): FieldConfigPatch | undefined {
  if (preset === undefined) return undefined;
  const { manualValue, defaultValue, ...rest } = preset;
  return {
    ...rest,
    ...(manualValue === undefined ? {} : { manualValue: localize(manualValue, language) }),
    ...(defaultValue === undefined ? {} : { defaultValue: localize(defaultValue, language) }),
  };
}
