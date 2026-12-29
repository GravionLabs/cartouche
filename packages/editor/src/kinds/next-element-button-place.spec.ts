import type { Direction, Rect } from '@gravionlabs/cartouche-format';
import { BUTTON_SIZE, buttonPlace } from './next-element-button-place';

const RECT: Rect = { x: 100, y: 100, width: 120, height: 60 };
const place = (over: Partial<Parameters<typeof buttonPlace>[0]> = {}) =>
  buttonPlace({
    rect: RECT,
    direction: 'top-bottom',
    elements: [RECT],
    paths: [],
    scale: 1,
    ...over,
  });

/** Whether the button at this middle covers some of the square around a point. */
const covers = (
  at: { x: number; y: number },
  point: { x: number; y: number },
  reach: number,
  scale = 1,
) => {
  const half = BUTTON_SIZE / scale / 2 + reach;
  return Math.abs(at.x - point.x) < half && Math.abs(at.y - point.y) < half;
};

describe('the place of the "+"', () => {
  it.each([
    ['top-bottom', { x: 160, y: 178 }],
    ['bottom-top', { x: 160, y: 82 }],
    ['left-right', { x: 238, y: 130 }],
    ['right-left', { x: 82, y: 130 }],
  ] as const)('is ahead of the element %s', (direction: Direction, expected) => {
    const at = place({ direction, elements: [] });
    expect(at).toEqual(expected);
  });

  it.each([1, 0.5, 2])('keeps its size on the screen at a zoom of %s', (scale) => {
    expect(place({ scale }).y).toBeCloseTo(160 + (BUTTON_SIZE / 2 + 4) / scale);
  });

  it('keeps clear of the dot on the right side', () => {
    const at = place({ direction: 'left-right' });
    expect(at.x).toBeGreaterThan(220);
    expect(covers(at, { x: 220, y: 130 }, 14)).toBe(false);
  });

  it.each([0.5, 1, 2])('covers no end of a line that leaves or arrives, at %s', (scale) => {
    const at = place({
      scale,
      paths: [
        [
          { x: 160, y: 160 },
          { x: 160, y: 200 },
        ],
      ],
    });
    expect(covers(at, { x: 160, y: 168 }, 14, scale)).toBe(false);
    expect(covers(at, { x: 160, y: 192 }, 14, scale)).toBe(false);
  });

  it('goes to the side of a close next element, not beyond it, and lies on a group around', () => {
    const next = { x: 100, y: 165, width: 120, height: 60 };
    expect(place({ elements: [RECT, next] })).toEqual({ x: 250, y: 178 });

    const group = { x: 0, y: 0, width: 500, height: 500 };
    expect(place({ elements: [RECT, group] })).toEqual(place());
  });
});
