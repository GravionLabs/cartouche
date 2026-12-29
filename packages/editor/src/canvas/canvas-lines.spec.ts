import { drawnLines, INSERT_SIZE, insertPoint, pointAlong } from './canvas-lines';

const PATH = [
  { x: 0, y: 0 },
  { x: 0, y: 100 },
  { x: 100, y: 100 },
];

describe('the "+" of a line', () => {
  it('stands in the middle of a line without a text', () => {
    expect(insertPoint(PATH)).toEqual({ x: 0, y: 100 });
    expect(pointAlong(PATH, 0.25)).toEqual({ x: 0, y: 50 });
  });

  it('moves along the line off its text', () => {
    const point = insertPoint(PATH, [{ key: 'guard', text: '[ok]', position: { x: 0, y: 100 } }]);

    expect(point.x).toBe(0);
    expect(point.y).toBeLessThanOrEqual(100 - 10 - INSERT_SIZE / 2);
  });

  it('stands right of a text that leaves no place on the line', () => {
    const short = [
      { x: 0, y: 0 },
      { x: 0, y: 30 },
    ];
    const point = insertPoint(short, [{ key: 'guard', text: 'paid', position: { x: 0, y: 15 } }]);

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
