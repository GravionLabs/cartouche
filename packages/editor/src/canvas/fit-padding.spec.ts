import { FIT_ROOM, fitBelow, fitPadding, fitTop } from './fit-padding';

describe('fitPadding', () => {
  const area = { width: 848, height: 660 };
  /** The zoom f-flow arrives at with a padding. */
  const zoom = (diagram: { width: number; height: number }) => {
    const { x, y } = fitPadding(area, diagram);
    return Math.min(1, area.width / (diagram.width + x), area.height / (diagram.height + y));
  };

  it('keeps the room below a diagram of any height', () => {
    for (const height of [500, 2000, 10000]) {
      const scale = zoom({ width: 100, height });

      expect((area.height - height * scale) / 2).toBeCloseTo(FIT_ROOM.y);
    }
  });

  it('keeps the room beside a wide diagram', () => {
    const scale = zoom({ width: 4000, height: 100 });

    expect((area.width - 4000 * scale) / 2).toBeCloseTo(FIT_ROOM.x);
  });

  it('is that of 100 % for a small diagram, and when nothing can be measured', () => {
    const plain = { x: 2 * FIT_ROOM.x, y: 2 * FIT_ROOM.y };

    expect(fitPadding(area, { width: 100, height: 100 })).toEqual(plain);
    expect(fitPadding(area, { width: 0, height: 0 })).toEqual(plain);
    expect(fitPadding({ width: 0, height: 0 }, { width: 0, height: 0 })).toEqual(plain);
  });

  it('keeps more room at the top only for a panel that reaches further than the room', () => {
    expect(fitTop(100, [])).toBe(FIT_ROOM.y);
    expect(fitTop(100, [{ bottom: 158 }])).toBe(FIT_ROOM.y);
    expect(fitTop(100, [{ bottom: 300 }])).toBe(208);
  });
});

describe('fitBelow', () => {
  const area = { width: 1430, height: 795 };
  const diagram = { x: 40, y: 20, width: 1800, height: 900 };
  /** Where the fitted diagram is on the canvas. */
  const shown = (top: number) => {
    const { scale, position } = fitBelow(area, diagram, top);
    const y = position.y + diagram.y * scale;
    return {
      scale,
      left: position.x + diagram.x * scale,
      top: y,
      bottom: area.height - y - diagram.height * scale,
    };
  };

  it('keeps the room of the panel at the top only', () => {
    const view = shown(300);

    expect(view.scale).toBeCloseTo((795 - 300 - FIT_ROOM.y) / 900);
    expect(view.top).toBeCloseTo(300);
    expect(view.bottom).toBeCloseTo(FIT_ROOM.y);
    expect(view.left).toBeCloseTo((1430 - 1800 * view.scale) / 2);
  });

  it('keeps the diagram below a panel that reaches below half of the canvas', () => {
    const view = shown(450);

    expect(view.scale).toBeCloseTo((795 - 450 - FIT_ROOM.y) / 900);
    expect(view.top).toBeCloseTo(450);
    expect(view.bottom).toBeCloseTo(FIT_ROOM.y);
  });

  it('gives up the room at the bottom when the panel leaves none for it', () => {
    const view = shown(750);

    expect(view.scale).toBeCloseTo(45 / 900);
    expect(view.top).toBeCloseTo(750);
  });
});
