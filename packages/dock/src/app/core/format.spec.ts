import { messagesFor, type TableInfo } from '@texte-distant/shared';
import {
  ageText,
  parseTargetKey,
  statusTone,
  tableLabel,
  targetChoices,
  targetKey,
} from './format';

const t = messagesFor('fr').dock;
const table = (n: string, p1: string, p2: string | null): TableInfo => ({
  pairingId: `p${n}`,
  table: n,
  p1,
  p2,
  bye: p2 === null,
  featured: null,
});

describe('ageText', () => {
  const now = Date.parse('2026-01-01T12:00:00Z');
  it('gives the age of a date', () => {
    expect(ageText(t, null, now)).toBeNull();
    expect(ageText(t, '2026-01-01T12:00:00Z', now)).toBe('à l’instant');
    expect(ageText(t, '2026-01-01T11:59:30Z', now)).toBe('il y a 30 s');
    expect(ageText(t, '2026-01-01T11:55:00Z', now)).toBe('il y a 5 min');
    expect(ageText(t, '2026-01-01T09:00:00Z', now)).toBe('il y a 3 h');
  });
  it('ignores bad dates and clocks ahead', () => {
    expect(ageText(t, 'not a date', now)).toBeNull();
    expect(ageText(t, '2026-01-01T12:00:10Z', now)).toBe('à l’instant');
  });
});

describe('statusTone', () => {
  it('colours each status', () => {
    expect(statusTone('OK')).toBe('ok');
    expect(statusTone('STARTING')).toBe('warn');
    expect(statusTone('DEGRADED')).toBe('warn');
    expect(statusTone('DOWN')).toBe('error');
    expect(statusTone('STOPPED')).toBe('idle');
    expect(statusTone(undefined)).toBe('idle');
  });
});

describe('targets', () => {
  it('labels tables and byes', () => {
    expect(tableLabel(t, table('4', 'Alice', 'Bob'))).toBe('Table 4 : Alice vs Bob');
    expect(tableLabel(t, table('9', 'Carol', null))).toBe('Table 9 : Carol (bye)');
  });

  it('round-trips select keys', () => {
    for (const target of [
      { kind: 'featured', n: 2 },
      { kind: 'table', table: '12' },
      { kind: 'table', table: 'A:1' },
    ] as const) {
      expect(parseTargetKey(targetKey(target))).toEqual(target);
    }
    expect(parseTargetKey('featured:4')).toBeNull();
    expect(parseTargetKey('table: ')).toBeNull();
    expect(parseTargetKey('other:1')).toBeNull();
  });

  it('offers the featured matches, the tables, and the followed table when missing', () => {
    const tables = [table('1', 'Alice', 'Bob'), { ...table('2', 'X', 'Y'), table: null }];
    const keys = (current: Parameters<typeof targetChoices>[2]) =>
      targetChoices(t, tables, current).map((c) => c.key);
    expect(keys({ kind: 'featured', n: 1 })).toEqual([
      'featured:1',
      'featured:2',
      'featured:3',
      'table:1',
    ]);
    expect(targetChoices(t, tables, { kind: 'table', table: '7' }).at(-1)).toEqual({
      key: 'table:7',
      label: 'Table 7',
    });
    expect(keys({ kind: 'table', table: '1' }).filter((k) => k === 'table:1')).toHaveLength(1);
  });
});
