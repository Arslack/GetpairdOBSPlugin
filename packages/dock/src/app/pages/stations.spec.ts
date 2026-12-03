import type { Station } from '@texte-distant/shared';
import { nextSlotId } from './stations';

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
