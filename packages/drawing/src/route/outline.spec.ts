import { describe, expect, it } from 'vitest';
import { leaving } from './outline';

const rect = { x: 0, y: 0, width: 200, height: 100 };
const middle = { x: 100, y: 50 };

describe('leaving', () => {
  it('leaves an ellipse on its outline, not on the box around it', () => {
    const point = leaving('ellipse', rect, middle, { x: 300, y: 150 });
    expect(((point.x - 100) / 100) ** 2 + ((point.y - 50) / 50) ** 2).toBeCloseTo(1);
    expect(point.x).toBeLessThan(200);
    expect(point.y - 50).toBeCloseTo((point.x - 100) / 2);
  });

  it('leaves from a point beside the middle', () => {
    const point = leaving('ellipse', rect, { x: 100, y: 80 }, { x: 400, y: 80 });
    expect(point.y).toBeCloseTo(80);
    expect(point.x).toBeCloseTo(180);
  });

  it('leaves a rectangle on its border', () => {
    expect(leaving('rect', rect, middle, { x: 100, y: -40 })).toEqual({ x: 100, y: 0 });
    expect(leaving('rect', rect, middle, { x: 400, y: 50 })).toEqual({ x: 200, y: 50 });
  });

  it('takes a point outside as the middle, and stays there for a line without length', () => {
    expect(leaving('rect', rect, { x: 500, y: 50 }, { x: 400, y: 50 })).toEqual({ x: 200, y: 50 });
    expect(leaving('ellipse', rect, middle, middle)).toEqual(middle);
    expect(leaving('rect', { ...rect, width: 0 }, middle, { x: 9, y: 9 })).toEqual({ x: 0, y: 50 });
  });
});
