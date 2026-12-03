import type {
  FeaturedSlot,
  Messages,
  SlotTarget,
  SourceStatus,
  TableInfo,
} from '@texte-distant/shared';

type DockTexts = Messages['dock'];

/** "3 s ago", "2 min ago"… from an ISO date; `null` when there is no date. */
export function ageText(t: DockTexts, iso: string | null, now: number): string | null {
  if (iso === null) return null;
  const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (Number.isNaN(seconds)) return null;
  if (seconds < 2) return t.age.now;
  if (seconds < 60) return t.age.seconds(seconds);
  if (seconds < 3600) return t.age.minutes(Math.floor(seconds / 60));
  return t.age.hours(Math.floor(seconds / 3600));
}

/** Colour of a Source state: green, orange or red. */
export function statusTone(status: SourceStatus | undefined): 'ok' | 'warn' | 'error' | 'idle' {
  switch (status) {
    case 'OK':
      return 'ok';
    case 'DEGRADED':
    case 'STARTING':
      return 'warn';
    case 'DOWN':
      return 'error';
    default:
      return 'idle';
  }
}

/** "Table 12: Dupont vs Martin", or the bye line. */
export function tableLabel(t: DockTexts, table: TableInfo): string {
  const number = table.table ?? t.direct.noTable;
  return table.bye || table.p2 === null
    ? t.direct.tableBye(number, table.p1)
    : t.direct.table(number, table.p1, table.p2);
}

/** Value of a target in a `<select>`: `featured:1`, `table:12`. */
export function targetKey(target: SlotTarget): string {
  return target.kind === 'featured' ? `featured:${target.n}` : `table:${target.table}`;
}

export function parseTargetKey(key: string): SlotTarget | null {
  const [kind, value = ''] = key.split(/:(.*)/s);
  if (kind === 'featured') {
    const n = Number(value);
    return n === 1 || n === 2 || n === 3 ? { kind: 'featured', n: n as FeaturedSlot } : null;
  }
  return kind === 'table' && value.trim() !== '' ? { kind: 'table', table: value.trim() } : null;
}

/** Choices of a slot target: the featured matches, then every table of the round. */
export function targetChoices(
  t: DockTexts,
  tables: readonly TableInfo[],
  current: SlotTarget,
): { key: string; label: string }[] {
  const choices = ([1, 2, 3] as const).map((n) => ({
    key: `featured:${n}`,
    label: t.direct.featured(n),
  }));
  for (const table of tables) {
    if (table.table !== null)
      choices.push({ key: `table:${table.table}`, label: tableLabel(t, table) });
  }
  // The table followed stays choosable while it is missing from the round.
  const key = targetKey(current);
  if (!choices.some((c) => c.key === key) && current.kind === 'table') {
    choices.push({ key, label: t.direct.table(current.table, '?', '?') });
  }
  return choices;
}
