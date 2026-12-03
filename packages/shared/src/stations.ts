import { z } from 'zod';
import { fieldConfigPatchSchema } from './fields.js';
import { fr } from './i18n/fr.js';
import { FEATURED_SLOTS } from './models.js';

/** Stations (one per stream / OBS) and their slots (PLAN.md §11.1). */

export const slotTargetSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('featured'),
    n: z.literal(FEATURED_SLOTS, { error: fr.stations.invalidFeatured }),
  }),
  z.object({
    kind: z.literal('table'),
    table: z.string().trim().min(1, fr.stations.missingTable),
  }),
]);
export type SlotTarget = z.output<typeof slotTargetSchema>;

export const slotSchema = z.object({
  /** "A", "B"…: part of the field ids (`slot.A.p1.name`). */
  id: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{1,8}$/, fr.stations.invalidSlotId),
  label: z.string().default(''),
  target: slotTargetSchema,
  /** New round: keep the same target, or freeze the values until the operator chooses. */
  onNewRound: z.enum(['keep', 'prompt']).default('keep'),
  /** "À l'antenne": values frozen. */
  locked: z.boolean().default(false),
});
export type Slot = z.output<typeof slotSchema>;

export const DEFAULT_TEMPLATES = {
  pairing: 'Table {table} : {p1}  {p1_score} - {p2_score}  {p2}',
  pairingBye: 'Table {table} : {p1} (BYE)',
  standing: '{rank}. {name}  {record}  ({match_points} pts)',
} as const;

/** Line templates of the multi-line fields (`list.pairings`, `list.standings`). */
export const lineTemplatesSchema = z.object({
  pairing: z.string().default(DEFAULT_TEMPLATES.pairing),
  pairingBye: z.string().default(DEFAULT_TEMPLATES.pairingBye),
  standing: z.string().default(DEFAULT_TEMPLATES.standing),
});
export type LineTemplates = z.output<typeof lineTemplatesSchema>;

/** The token of a station is a secret: stored encrypted, never in `config.json`. */
export const stationSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1),
  sourceId: z.string().min(1),
  slots: z
    .array(slotSchema)
    .default([])
    .refine((slots) => new Set(slots.map((s) => s.id)).size === slots.length, {
      message: fr.stations.duplicateSlot,
    }),
  /**
   * Field settings of the station: keyed by a slot-less id (`p1.name`, every slot) or by a
   * full id (`slot.A.p1.name`, `tournament.name`).
   */
  fields: z.record(z.string(), fieldConfigPatchSchema).default({}),
  templates: lineTemplatesSchema.prefault({}),
});
export type Station = z.output<typeof stationSchema>;
