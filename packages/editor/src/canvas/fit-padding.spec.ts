import { FIT_ROOM, fitAround, fitPadding, inTheWay } from './fit-padding';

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
});

describe('inTheWay', () => {
  const area = { width: 1000, height: 600 };

  it('is a panel that reaches into the room a centered fit leaves to the diagram', () => {
    expect(inTheWay(area, [])).toBe(false);
    expect(inTheWay(area, [{ x: 16, y: 16, width: 288, height: 40 }])).toBe(false);
    expect(inTheWay(area, [{ x: 700, y: 16, width: 284, height: 400 }])).toBe(true);
  });
});

describe('fitAround', () => {
  const area = { width: 1430, height: 795 };
  const diagram = { x: 40, y: 20, width: 1800, height: 900 };
  /** Where the fitted diagram is on the canvas. */
  const shown = (panels: Parameters<typeof fitAround>[2], of = diagram) => {
    const { scale, position } = fitAround(area, of, panels);
    const x = position.x + of.x * scale;
    const y = position.y + of.y * scale;
    return {
      scale,
      left: x,
      top: y,
      right: x + of.width * scale,
      bottom: y + of.height * scale,
    };
  };
  const above = (bottom: number) => [{ x: 0, y: 0, width: area.width, height: bottom }];

  it('keeps the diagram below a panel over the width, with the room at the bottom', () => {
    for (const bottom of [300, 450]) {
      const view = shown(above(bottom));

      expect(view.top).toBeCloseTo(bottom + 8);
      expect(view.bottom).toBeCloseTo(area.height - FIT_ROOM.y);
      expect((view.left + view.right) / 2).toBeCloseTo(area.width / 2);
    }
  });

  it('gives up the room at the bottom when the panel leaves none for it', () => {
    const view = shown(above(742));

    expect(view.scale).toBeCloseTo(45 / 900);
    expect(view.top).toBeCloseTo(750);
  });

  it('keeps the diagram beside panels at the sides', () => {
    const view = shown([
      { x: 16, y: 16, width: 150, height: 760 },
      { x: 1100, y: 16, width: 314, height: 700 },
    ]);

    expect(view.left).toBeGreaterThanOrEqual(166 + 8 - 1e-9);
    expect(view.right).toBeLessThanOrEqual(1100 - 8 + 1e-9);
  });

  it('keeps a small diagram in the middle, as far as the panels allow', () => {
    const small = { x: 0, y: 0, width: 200, height: 100 };
    const middle = shown([{ x: 1100, y: 16, width: 314, height: 700 }], small);

    expect(middle.scale).toBe(1);
    expect((middle.left + middle.right) / 2).toBeCloseTo(area.width / 2);
    expect(shown([{ x: 700, y: 16, width: 714, height: 700 }], small).right).toBeCloseTo(692);
  });

  it('does not heed panels that leave no room beside or below them', () => {
    const view = shown([{ x: 0, y: 0, width: area.width, height: area.height }]);

    expect(view.scale).toBeCloseTo((area.height - 2 * FIT_ROOM.y) / 900);
  });
});
