import { drawnLines, INSERT_SIZE, insertPoint, pointAlong } from './canvas-lines';

const PATH = [
  { x: 0, y: 0 },
  { x: 0, y: 100 },
  { x: 100, y: 100 },
];

const guard = (text: string, x: number, y: number, width: number) => ({
  key: 'guard',
  text,
  position: { x, y },
  size: { width, height: 18 },
});

describe('the "+" of a line', () => {
  it('stands in the middle of a line without a text', () => {
    expect(insertPoint(PATH)).toEqual({ x: 0, y: 100 });
    expect(pointAlong(PATH, 0.25)).toEqual({ x: 0, y: 50 });
  });

  it('moves along the line off its text', () => {
    const point = insertPoint(PATH, [guard('[ok]', 0, 100, 32)]);

    expect(point.x).toBe(0);
    expect(point.y).toBeLessThanOrEqual(100 - 10 - INSERT_SIZE / 2);
  });

  it('stands right of a text that leaves no place on the line', () => {
    const short = [
      { x: 0, y: 0 },
      { x: 0, y: 30 },
    ];
    const point = insertPoint(short, [guard('paid', 0, 15, 32)]);

    // Four characters of 8 and the padding of 12, half of it, and half the button.
    expect(point).toEqual({ x: 34, y: 15 });
  });

  it('is only on the line it is for, and not while its text is typed', () => {
    const lines = [
      { id: 'a', sourceId: 'x', targetId: 'y', path: PATH },
      { id: 'b', sourceId: 'x', targetId: 'y' },
    ];
    const inserts = (insertable?: string, lineId?: string) =>
      drawnLines(lines, {}, lineId ? { lineId, key: 'guard' } : undefined, insertable).map(
        (line) => line.insert?.position,
      );

    expect(inserts()).toEqual([undefined, undefined]);
    expect(inserts('a')).toEqual([0.5, undefined]);
    expect(inserts('b')).toEqual([undefined, 0.5]);
    expect(inserts('a', 'a')).toEqual([undefined, undefined]);
  });
});
