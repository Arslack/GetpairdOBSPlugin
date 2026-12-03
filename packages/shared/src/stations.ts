import { z } from 'zod';
import { fieldConfigPatchSchema } from './fields.js';
import { getLanguage, LANGUAGES, msg, type Language } from './i18n/index.js';
import { FEATURED_SLOTS } from './models.js';

/** Stations (one per stream / OBS) and their slots (PLAN.md §11.1). */

export const slotTargetSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('featured'),
    n: z.literal(FEATURED_SLOTS, { error: () => msg.stations.invalidFeatured }),
  }),
  z.object({
    kind: z.literal('table'),
    table: z
      .string()
      .trim()
      .min(1, { error: () => msg.stations.missingTable }),
  }),
]);
export type SlotTarget = z.output<typeof slotTargetSchema>;

export const slotSchema = z.object({
  /** "A", "B"…: part of the field ids (`slot.A.p1.name`). */
  id: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{1,8}$/, { error: () => msg.stations.invalidSlotId }),
  label: z.string().default(''),
  target: slotTargetSchema,
  /** New round: keep the same target, or freeze the values until the operator chooses. */
  onNewRound: z.enum(['keep', 'prompt']).default('keep'),
  /** "On air" ("à l'antenne"): values frozen. */
  locked: z.boolean().default(false),
});
export type Slot = z.output<typeof slotSchema>;

export interface LineTemplates {
  pairing: string;
  pairingBye: string;
  standing: string;
}

/** Built-in line templates of each language. */
export const DEFAULT_TEMPLATES: Record<Language, LineTemplates> = {
  fr: {
    pairing: 'Table {table} : {p1}  {p1_score} - {p2_score}  {p2}',
    pairingBye: 'Table {table} : {p1} (BYE)',
    standing: '{rank}. {name}  {record}  ({match_points} pts)',
  },
  en: {
    pairing: 'Table {table}: {p1}  {p1_score} - {p2_score}  {p2}',
    pairingBye: 'Table {table}: {p1} (BYE)',
    standing: '{rank}. {name}  {record}  ({match_points} pts)',
  },
};

/**
 * A template of a station; missing = the built-in one of the current language. A value equal
 * to a built-in template (saved by an earlier version) is treated as missing, so that it
 * follows the language too.
 */
const templateSchema = (key: keyof LineTemplates) =>
  z
    .string()
    .optional()
    .transform((value) =>
      value === undefined || LANGUAGES.some((l) => DEFAULT_TEMPLATES[l][key] === value)
        ? undefined
        : value,
    );

/** Line templates of the multi-line fields (`list.pairings`, `list.standings`) of a station. */
export const lineTemplatesSchema = z.object({
  pairing: templateSchema('pairing'),
  pairingBye: templateSchema('pairingBye'),
  standing: templateSchema('standing'),
});
export type StationTemplates = z.output<typeof lineTemplatesSchema>;

/** Templates to use: the station's own, else the built-in ones of `language`. */
export function templatesFor(
  templates: StationTemplates,
  language: Language = getLanguage(),
): LineTemplates {
  const defaults = DEFAULT_TEMPLATES[language];
  return {
    pairing: templates.pairing ?? defaults.pairing,
    pairingBye: templates.pairingBye ?? defaults.pairingBye,
    standing: templates.standing ?? defaults.standing,
  };
}

/** The token of a station is a secret: stored encrypted, never in `config.json`. */
export const stationSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1),
  sourceId: z.string().min(1),
  slots: z
    .array(slotSchema)
    .default([])
    .refine((slots) => new Set(slots.map((s) => s.id)).size === slots.length, {
      error: () => msg.stations.duplicateSlot,
    }),
  /**
   * Field settings of the station: keyed by a slot-less id (`p1.name`, every slot) or by a
   * full id (`slot.A.p1.name`, `tournament.name`).
   */
  fields: z.record(z.string(), fieldConfigPatchSchema).default({}),
  templates: lineTemplatesSchema.prefault({}),
});
export type Station = z.output<typeof stationSchema>;
