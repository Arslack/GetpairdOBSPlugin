import {
  counterDefault,
  DEFAULT_FIELD_CONFIG,
  findCounter,
  localizePreset,
  type FieldConfig,
  type FieldConfigPatch,
  type FieldValue,
  type GameProfile,
  type Station,
} from '@texte-distant/shared';
import { parseFieldId } from './catalog.js';

/**
 * Settings of a field, the most precise level winning (PLAN.md §12): built-in defaults →
 * profile counter default → profile preset (in the current language) → station (`p1.name`) → slot (`slot.A.p1.name`).
 */
export function effectiveConfig(
  fieldId: string,
  profile: GameProfile,
  station: Station,
  format: string,
): FieldConfig {
  const parsed = parseFieldId(fieldId);
  const generic = parsed?.kind === 'match' || parsed?.kind === 'player' ? parsed.rest : fieldId;
  const counter = parsed?.kind === 'player' ? findCounter(profile, parsed.field) : undefined;

  const layers: (FieldConfigPatch | undefined)[] = [
    counter ? { defaultValue: counterDefault(counter, format) } : undefined,
    localizePreset(profile.fieldPresets[generic]),
    station.fields[generic],
    generic === fieldId ? undefined : station.fields[fieldId],
  ];
  const config = { ...DEFAULT_FIELD_CONFIG };
  for (const layer of layers) {
    if (layer === undefined) continue;
    if (layer.mode !== undefined) config.mode = layer.mode;
    if (layer.manualValue !== undefined) config.manualValue = layer.manualValue;
    if (layer.defaultValue !== undefined) config.defaultValue = layer.defaultValue;
    if (layer.fallback !== undefined) config.fallback = layer.fallback;
  }
  // A value typed in the dock shows as FORCED, the settings underneath staying as they are.
  const override = station.fields[fieldId]?.override;
  return override === undefined ? config : { ...config, mode: 'FORCED', manualValue: override };
}

export interface ResolveInput {
  config: FieldConfig;
  /**
   * The site can give this field: a snapshot is there, the Source is not down and, for a slot
   * field, the slot follows a match (with that player).
   */
  apiAvailable: boolean;
  /** Value read in the snapshot (`null`: missing). */
  apiValue: string | null;
  /** Value displayed until now. */
  last: FieldValue | null;
  /** Answer typed for a `REQUIRED` prompt (for the match followed now). */
  answer?: string | undefined;
  /** Slot "à l'antenne" (or waiting for a choice after a new round). */
  locked: boolean;
  /** ISO date of the computation. */
  now: string;
}

export interface ResolveResult {
  value: FieldValue;
  /** `REQUIRED` field with neither an API value nor a manual one: ask the operator. */
  needsInput: boolean;
}

const KEPT_ORIGINS: readonly FieldValue['origin'][] = ['api', 'last_known', 'locked'];

const present = (text: string | null | undefined): text is string =>
  text !== null && text !== undefined && text.trim() !== '';

/**
 * Value to display (PLAN.md §12): `FORCED` or `API` with a manual value → locked slot →
 * `DEFAULT` → valid API value →
 * fallback, asking for input when a `REQUIRED` field is empty. Pure function.
 */
export function resolveField(input: ResolveInput): ResolveResult {
  const { config, last } = input;
  const result = (text: string, origin: FieldValue['origin'], needsInput = false) => {
    // The date only moves when what is displayed changes.
    const same = last !== null && last.text === text && last.origin === origin;
    return { value: { text, origin, updatedAt: same ? last.updatedAt : input.now }, needsInput };
  };

  // A value typed by the operator is shown even on a slot "à l'antenne" (typo fixed on air);
  // in API mode, only when one was typed.
  if (config.mode === 'FORCED' || (config.mode === 'API' && present(config.manualValue))) {
    return result(config.manualValue, 'manual');
  }
  // Frozen as displayed, with the date of the value.
  if (input.locked && last !== null) {
    return { value: { ...last, origin: 'locked' }, needsInput: false };
  }
  if (config.mode === 'DEFAULT') return result(config.defaultValue, 'default');

  if (input.apiAvailable && present(input.apiValue)) return result(input.apiValue, 'api');
  if (config.mode === 'REQUIRED') {
    const typed = present(input.answer) ? input.answer : config.manualValue;
    if (present(typed)) return result(typed, 'manual');
  }
  // Only ask while the site answers: during an outage the fallback is enough.
  const needsInput = config.mode === 'REQUIRED' && input.apiAvailable;

  // Only a value that came from the site is kept; its date shows how old it is.
  if (
    config.fallback === 'KEEP_LAST' &&
    last !== null &&
    KEPT_ORIGINS.includes(last.origin) &&
    present(last.text)
  ) {
    return {
      value: { text: last.text, origin: 'last_known', updatedAt: last.updatedAt },
      needsInput,
    };
  }
  if (config.fallback !== 'EMPTY' && present(config.defaultValue)) {
    return result(config.defaultValue, 'default', needsInput);
  }
  return result('', 'empty', needsInput);
}
