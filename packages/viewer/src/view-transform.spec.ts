import { describe, expect, it } from 'vitest';
import { fitView, MAX_SCALE, revealBox, zoomAt } from './view-transform';

describe('view', () => {
  it('fits, centered and never larger than the real size', () => {
    expect(fitView({ width: 100, height: 100 }, { width: 400, height: 300 })).toEqual({
      scale: 1,
      x: 150,
      y: 100,
    });
    expect(fitView({ width: 736, height: 100 }, { width: 400, height: 300 }).scale).toBe(0.5);
  });

  it('keeps the point under the anchor when zooming, within the limits', () => {
    const view = zoomAt({ scale: 1, x: 0, y: 0 }, 2, { x: 100, y: 50 });
    expect(view).toEqual({ scale: 2, x: -100, y: -50 });
    expect(zoomAt(view, 100, { x: 0, y: 0 }).scale).toBe(MAX_SCALE);
  });

  it('moves a box into view', () => {
    const view = revealBox(
      { scale: 1, x: 0, y: 0 },
      { x: -50, y: 10, width: 10, height: 10 },
      { width: 400, height: 300 },
    );
    expect(view).toEqual({ scale: 1, x: 74, y: 14 });
  });
});
