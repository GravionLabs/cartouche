import { describe, expect, it } from 'vitest';
import { bendInserted, bendMoved, bendRemoved, bendsAfterMove, shiftedBends } from './bends';

const bends = [
  { x: 10, y: 20 },
  { x: 30, y: 40 },
];

describe('bends of a line', () => {
  it('move with both ends that move by the same offset', () => {
    const by = { x: 5, y: -5 };

    expect(bendsAfterMove(bends, by, { ...by })).toEqual([
      { x: 15, y: 15 },
      { x: 35, y: 35 },
    ]);
  });

  it.each([
    ['one end moves', { x: 5, y: 0 }, { x: 0, y: 0 }],
    ['the ends move apart', { x: 5, y: 0 }, { x: 5, y: 1 }],
    ['nothing moves', { x: 0, y: 0 }, { x: 0, y: 0 }],
  ])('stay, the list itself, when %s', (_, from, to) => {
    expect(bendsAfterMove(bends, from, to)).toBe(bends);
  });

  it('are whole numbers after a shift', () => {
    expect(shiftedBends([{ x: 0, y: 0 }], { x: 1.6, y: -0.4 })).toEqual([{ x: 2, y: 0 }]);
  });

  it('takes a new one before the one at its place and at the end', () => {
    expect(bendInserted(bends, 1, { x: 1.4, y: 2 })).toEqual([bends[0], { x: 1, y: 2 }, bends[1]]);
    expect(bendInserted(bends, 2, { x: 1, y: 2 })).toEqual([...bends, { x: 1, y: 2 }]);
    expect(bendInserted([], 0, { x: 1, y: 2 })).toEqual([{ x: 1, y: 2 }]);
  });

  it('moves and removes one and keeps the others', () => {
    expect(bendMoved(bends, 0, { x: 1, y: 2 })).toEqual([{ x: 1, y: 2 }, bends[1]]);
    expect(bendRemoved(bends, 0)).toEqual([bends[1]]);
  });

  it('changes nothing at a place outside the list or for the same place', () => {
    for (const index of [-1, 3, 0.5]) {
      expect(bendInserted(bends, index, { x: 1, y: 2 })).toBe(bends);
    }
    expect(bendMoved(bends, 2, { x: 1, y: 2 })).toBe(bends);
    expect(bendMoved(bends, 0, { x: 10.2, y: 20 })).toBe(bends);
    expect(bendRemoved(bends, 2)).toBe(bends);
  });
});
