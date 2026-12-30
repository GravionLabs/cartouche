import { describe, expect, it } from 'vitest';
import { straightRoutes } from './straight';

const cards = new Map([
  ['a', { x: 0, y: 0, width: 100, height: 60 }],
  ['b', { x: 0, y: 300, width: 100, height: 60 }],
]);
const route = (bends: { x: number; y: number }[], to = 'b') =>
  straightRoutes([{ id: 'r', from: 'a', to, bends }], cards).get('r');

describe('straightRoutes with bends', () => {
  it('leaves each card straight across from a bend that is level with it', () => {
    const bends = [
      { x: 200, y: 20 },
      { x: 200, y: 340 },
    ];
    expect(route(bends)).toEqual([{ x: 100, y: 20 }, ...bends, { x: 100, y: 340 }]);
    expect(route([{ x: 30, y: 150 }])).toEqual([
      { x: 30, y: 60 },
      { x: 30, y: 150 },
      { x: 30, y: 300 },
    ]);
  });

  it('leaves each card towards a bend that is not level with it', () => {
    // From the middle of the cards, (50, 30) and (50, 330), to the bend.
    expect(route([{ x: 350, y: 180 }])).toEqual([
      { x: 100, y: 55 },
      { x: 350, y: 180 },
      { x: 100, y: 305 },
    ]);
  });

  it('leaves out a bend inside a card, not one on its border', () => {
    const border = { x: 100, y: 30 };
    expect(route([{ x: 50, y: 30 }, border, { x: 20, y: 320 }])).toEqual([
      border,
      border,
      { x: 55, y: 300 },
    ]);
  });

  it('is the line without bends when none is left', () => {
    const plain = [
      { x: 50, y: 60 },
      { x: 50, y: 300 },
    ];
    expect(route([])).toEqual(plain);
    expect(route([{ x: 50, y: 30 }])).toEqual(plain);
  });

  it('leaves the loop of a card to itself as it is', () => {
    const loop = route([{ x: 200, y: 200 }], 'a');
    expect(loop).toHaveLength(5);
    expect(loop).toEqual(route([], 'a'));
  });
});
