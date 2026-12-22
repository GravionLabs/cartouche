import { freeArea, nearestFree, shrinkToFree } from './free-area';

const view = { width: 1000, height: 600 };
const size = { width: 160, height: 80 };
const rect = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

describe('freeArea', () => {
  it('is the whole view without panels', () => {
    expect(freeArea(view, [], size)).toEqual(rect(0, 0, 1000, 600));
  });

  it('leaves out a panel at the side', () => {
    expect(freeArea(view, [rect(700, 16, 284, 400)], size)).toEqual(rect(0, 0, 700, 600));
  });

  it('leaves out inspector, toolbar, details card and minimap together', () => {
    const panels = [
      rect(700, 16, 284, 500), // inspector
      rect(300, 540, 400, 44), // toolbar
      rect(16, 16, 180, 260), // details card
      rect(16, 464, 160, 120), // minimap
    ];

    const free = freeArea(view, panels, size);

    expect(free).toEqual(rect(196, 0, 504, 540));
    for (const p of panels) {
      const overlaps =
        free.x < p.x + p.width &&
        free.x + free.width > p.x &&
        free.y < p.y + p.height &&
        free.y + free.height > p.y;
      expect(overlaps).toBe(false);
    }
  });

  it('prefers a smaller area that holds the element to a larger one that does not', () => {
    // Beside the panel is room for 300×600, above it for 1000×200.
    const panel = rect(300, 200, 700, 400);

    expect(freeArea(view, [panel], { width: 800, height: 100 })).toEqual(rect(0, 0, 1000, 200));
    expect(freeArea(view, [panel], { width: 100, height: 500 })).toEqual(rect(0, 0, 300, 600));
  });

  it('is the largest free area for an element that fits nowhere', () => {
    const free = freeArea(view, [rect(700, 0, 300, 600)], { width: 1600, height: 900 });

    expect(free).toEqual(rect(0, 0, 700, 600));
  });

  it('is the whole view when the panels leave no usable area', () => {
    expect(freeArea(view, [rect(100, 0, 900, 600)], size)).toEqual(rect(0, 0, 1000, 600));
  });

  it('ignores what a panel has outside the view', () => {
    expect(freeArea(view, [rect(1100, 0, 300, 600)], size)).toEqual(rect(0, 0, 1000, 600));
  });
});

describe('shrinkToFree', () => {
  const view = { width: 1000, height: 600 };
  const panel = { x: 700, y: 0, width: 300, height: 600 };

  it('leaves what a free area holds', () => {
    expect(shrinkToFree(view, [panel], { width: 700, height: 100 })).toBe(1);
  });

  it('shrinks to the width beside a panel', () => {
    expect(shrinkToFree(view, [panel], { width: 1400, height: 100 })).toBe(0.5);
  });
});

describe('nearestFree', () => {
  const view = { width: 1000, height: 600 };
  const panel = { x: 700, y: 0, width: 300, height: 600 };
  const size = { width: 100, height: 40 };

  it('keeps a free place', () => {
    expect(nearestFree(view, [panel], size, { x: 300, y: 8 })).toEqual({ x: 300, y: 8 });
  });

  it('moves out from under a panel and into the view', () => {
    expect(nearestFree(view, [panel], size, { x: 900, y: 8 })).toEqual({ x: 650, y: 8 });
    expect(nearestFree(view, [panel], size, { x: -200, y: 8 })).toEqual({ x: 50, y: 8 });
  });
});
