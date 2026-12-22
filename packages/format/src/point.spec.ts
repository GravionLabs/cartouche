import { describe, expect, it } from 'vitest';
import { roundPoint } from '@gravionlabs/cartouche-format';

describe('roundPoint', () => {
  it('rounds both coordinates to whole numbers', () => {
    expect(roundPoint({ x: 10.5, y: -3.7 })).toEqual({ x: 11, y: -4 });
  });

  it('never gives a negative zero', () => {
    const { x, y } = roundPoint({ x: -0.4, y: -0 });
    expect(Object.is(x, 0)).toBe(true);
    expect(Object.is(y, 0)).toBe(true);
  });
});
