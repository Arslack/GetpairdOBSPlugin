import type { Slot, Station } from '@texte-distant/shared';
import { nextSlotId, slotPatch, templateChange, type SlotDraft } from './stations';

describe('nextSlotId', () => {
  const station = (ids: string[]): Station => ({
    id: 's',
    name: 'S',
    sourceId: 'src',
    slots: ids.map((id) => ({
      id,
      label: '',
      target: { kind: 'featured', n: 1 },
      onNewRound: 'keep',
      locked: false,
    })),
    fields: {},
    templates: {},
  });

  it('gives the first free letter', () => {
    expect(nextSlotId(station([]))).toBe('A');
    expect(nextSlotId(station(['A', 'C']))).toBe('B');
    expect(nextSlotId(station([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']))).toBe('');
  });
});

describe('slotPatch', () => {
  const slot: Slot = {
    id: 'A',
    label: 'Main',
    target: { kind: 'featured', n: 1 },
    onNewRound: 'keep',
    locked: true,
  };
  const draft: SlotDraft = {
    stationId: 's',
    initial: slot,
    id: 'A',
    label: 'Main',
    kind: 'featured',
    n: 1,
    table: '',
    onNewRound: 'keep',
  };

  it('sends every setting of a new slot', () => {
    expect(slotPatch({ ...draft, initial: null, kind: 'table', table: '12' })).toEqual({
      label: 'Main',
      target: { kind: 'table', table: '12' },
      onNewRound: 'keep',
    });
  });

  it('sends only what was changed in the form', () => {
    expect(slotPatch(draft)).toEqual({});
    expect(slotPatch({ ...draft, label: 'Side' })).toEqual({ label: 'Side' });
    expect(slotPatch({ ...draft, n: 2, onNewRound: 'prompt' })).toEqual({
      target: { kind: 'featured', n: 2 },
      onNewRound: 'prompt',
    });
    expect(slotPatch({ ...draft, kind: 'table', table: '7' })).toEqual({
      target: { kind: 'table', table: '7' },
    });
  });
});

describe('templateChange', () => {
  it('changes one template, an empty one going back to the built-in template', () => {
    expect(templateChange('pairing', 'T{table}')).toEqual({ pairing: 'T{table}' });
    expect(templateChange('standing', '  ')).toEqual({ standing: null });
  });
});
