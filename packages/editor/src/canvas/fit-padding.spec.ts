import { FIT_ROOM, fitPadding, fitRoom } from './fit-padding';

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

  it('keeps the diagram below a panel at the top that reaches further than the room', () => {
    expect(fitRoom(100, [])).toEqual(FIT_ROOM);
    expect(fitRoom(100, [{ bottom: 158 }])).toEqual(FIT_ROOM);

    const room = fitRoom(100, [{ bottom: 300 }]);
    expect(room).toEqual({ x: FIT_ROOM.x, y: 208 });
    const { y } = fitPadding(area, { width: 100, height: 2000 }, room);
    const scale = area.height / (2000 + y);
    expect((area.height - 2000 * scale) / 2).toBeCloseTo(208);
  });
});
