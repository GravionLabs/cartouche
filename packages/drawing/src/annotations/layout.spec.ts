import type { Annotation, Point, Rect } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { type AnnotatedDrawing, layoutAnnotations } from './layout';

const box = (x: number, y: number, width = 100, height = 60): Rect => ({ x, y, width, height });
const note = (id: string, fields: object = {}): Annotation => ({
  id,
  type: 'note',
  text: 'Hi',
  ...fields,
});
const frame = (id: string, around: readonly string[], fields: object = {}): Annotation => ({
  id,
  type: 'frame',
  around,
  ...fields,
});

const drawing = (
  boxes: Record<string, Rect>,
  lines: Record<string, readonly Point[]> = {},
  labels: readonly Rect[] = [],
): AnnotatedDrawing => ({
  boxes: new Map(Object.entries(boxes)),
  lines: new Map(Object.entries(lines)),
  taken: [...Object.entries(boxes).flatMap(([id, rect]) => (lines[id] ? [] : [rect])), ...labels],
});

const apart = (a: Rect, b: Rect) =>
  a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

describe('the places of notes', () => {
  // "Hi" takes 16 by 18, and the padding of the card 20 by 12.
  const size = { width: 36, height: 30 };

  it('keeps a given position, with a line where the note faces its element', () => {
    const { notes, lines } = layoutAnnotations(
      [note('n', { to: 'a', position: { x: 200, y: 10 } })],
      drawing({ a: box(0, 0) }),
    );
    expect(notes.get('n')).toEqual({ x: 200, y: 10, ...size });
    expect(lines.get('n')).toEqual([
      { x: 200, y: 25 },
      { x: 100, y: 25 },
    ]);
  });

  it('has no line for a note that lies on its element', () => {
    const { lines } = layoutAnnotations(
      [note('n', { to: 'a', position: { x: 10, y: 10 } })],
      drawing({ a: box(0, 0) }),
    );
    expect(lines.size).toBe(0);
  });

  it('puts a note without a position to the right of its element, or where there is room', () => {
    const alone = layoutAnnotations([note('n', { to: 'a' })], drawing({ a: box(0, 0) }));
    expect(alone.notes.get('n')).toEqual({ x: 124, y: 15, ...size });

    const crowded = layoutAnnotations(
      [note('n', { to: 'a' })],
      drawing({ a: box(0, 0), b: box(110, 0, 1000) }),
    );
    expect(crowded.notes.get('n')).toEqual({ x: -60, y: 15, ...size });
  });

  it('puts notes without a known element below everything, side by side and without a line', () => {
    const { notes, lines } = layoutAnnotations(
      [note('n'), note('m', { to: 'gone' })],
      drawing({ a: box(0, 0) }),
    );
    expect(notes.get('n')).toEqual({ x: 0, y: 84, ...size });
    expect(notes.get('m')).toEqual({ x: 60, y: 84, ...size });
    expect(lines.size).toBe(0);
  });

  it('starts a new row below when a row is full, past notes with a position', () => {
    const annotations = [
      ...Array.from({ length: 30 }, (_, i) => note(`n${i}`)),
      note('fixed', { position: { x: 50, y: 90 } }),
    ];
    const { notes } = layoutAnnotations(annotations, drawing({ a: box(0, 0) }));
    const rects = [...notes.values()];
    rects.forEach((a, i) =>
      rects.slice(i + 1).forEach((b) => expect(apart(a, b), `${i}`).toBe(true)),
    );
    expect(Math.max(...rects.map(({ x, width }) => x + width))).toBeLessThanOrEqual(480);
  });

  it('goes below when nothing beside the element is free', () => {
    const { notes } = layoutAnnotations(
      [note('n', { to: 'a' })],
      drawing({ a: box(0, 0) }, {}, [box(-2000, -2000, 4000, 4000)]),
    );
    expect(notes.get('n')).toEqual({ x: -2000, y: 2024, ...size });
  });

  it('leads the line of a note about a line to that line', () => {
    const line = [
      { x: 0, y: 0 },
      { x: 0, y: 400 },
    ];
    const { notes, lines } = layoutAnnotations(
      [note('n', { to: 'r' })],
      drawing({ r: box(0, 0, 0, 400) }, { r: line }),
    );
    expect(notes.get('n')).toEqual({ x: 24, y: 185, ...size });
    expect(lines.get('n')).toEqual([
      { x: 24, y: 200 },
      { x: 0, y: 200 },
    ]);
  });

  it('crosses no other line where it need not, and goes below all of them', () => {
    const { notes } = layoutAnnotations([note('n', { to: 'a' }), note('m', { to: 'gone' })], {
      ...drawing({ a: box(0, 0) }),
      otherLines: [
        [
          { x: 140, y: -500 },
          { x: 140, y: 500 },
        ],
      ],
    });
    expect(notes.get('n')).toEqual({ x: -60, y: 15, ...size });
    expect(notes.get('m')!.y).toBe(524);
  });

  it('wraps a long text', () => {
    const { notes } = layoutAnnotations(
      [note('n', { text: 'word '.repeat(20) })],
      drawing({ a: box(0, 0) }),
    );
    // Five words of 24 characters in each of four rows.
    expect(notes.get('n')).toMatchObject({ width: 24 * 8 + 20, height: 4 * 18 + 12 });
  });

  it('places notes of an empty diagram', () => {
    expect(layoutAnnotations([note('n')], drawing({})).notes.get('n')).toEqual({
      x: 0,
      y: 0,
      ...size,
    });
  });
});

describe('the places of frames', () => {
  const boxes = { a: box(0, 0), b: box(200, 0), c: box(400, 0) };

  it('encloses the known elements with room between, and its name above them', () => {
    const { frames } = layoutAnnotations(
      [frame('f', ['a', 'b', 'gone', 'a'], { name: 'One' }), frame('plain', ['c'])],
      drawing(boxes),
    );
    expect(frames.get('f')).toEqual({
      box: { x: -10, y: -28, width: 320, height: 98 },
      name: { x: 0, y: -23, width: 24, height: 18 },
    });
    expect(frames.get('plain')).toEqual({ box: { x: 390, y: -10, width: 120, height: 80 } });
  });

  it('leaves out a frame without a known element', () => {
    expect(layoutAnnotations([frame('f', ['gone'])], drawing(boxes)).frames.size).toBe(0);
  });

  it.each([
    ['fewer elements', ['a', 'b'], ['a']],
    ['the same elements', ['a', 'b'], ['a', 'b']],
    ['elements that reach as far', ['a', 'b', 'c'], ['a', 'c']],
  ])('puts a frame with %s inside the other', (_, more, fewer) => {
    const { frames } = layoutAnnotations(
      [frame('outer', more, { name: 'Outer' }), frame('inner', fewer, { name: 'Inner' })],
      drawing(boxes),
    );
    const [outer, inner] = [frames.get('outer')!.box, frames.get('inner')!.box];
    expect(outer.x).toBeLessThan(inner.x);
    expect(outer.y).toBeLessThan(inner.y);
    expect(outer.x + outer.width).toBeGreaterThan(inner.x + inner.width);
    expect(outer.y + outer.height).toBeGreaterThan(inner.y + inner.height);
  });

  it('has its name below when a text stands above', () => {
    const { frames } = layoutAnnotations(
      [frame('f', ['a'], { name: 'One' })],
      drawing(boxes, {}, [box(0, -30, 100, 20)]),
    );
    expect(frames.get('f')).toEqual({
      box: { x: -10, y: -10, width: 120, height: 98 },
      name: { x: 0, y: 65, width: 24, height: 18 },
    });
  });

  it('moves its name along the border when both ends of it are taken', () => {
    const { frames } = layoutAnnotations(
      [frame('f', ['a', 'b'], { name: 'One' })],
      drawing(boxes, {}, [box(-20, -30, 340, 20), box(-20, 62, 60, 20)]),
    );
    const name = frames.get('f')!.name!;
    // Free from 40 on.
    expect(name).toMatchObject({ y: 65, width: 24, height: 18 });
    expect(name.x).toBeGreaterThanOrEqual(40);
    expect(name.x).toBeLessThan(55);
    expect(frames.get('f')!.box).toEqual({ x: -10, y: -10, width: 320, height: 98 });
  });

  it('has its name in a frame of any width', () => {
    const { frames } = layoutAnnotations(
      [frame('f', ['a', 'far'], { name: 'One' })],
      drawing({ a: box(0, 0), far: box(2 ** 52, 0) }, {}, [
        box(-20, -30, 340, 20),
        box(-20, 62, 60, 20),
      ]),
    );
    expect(frames.get('f')!.name!.x).toBeGreaterThan(300);
  });

  it('keeps its name above, covered, when there is no room at all', () => {
    const { frames } = layoutAnnotations(
      [frame('f', ['a'], { name: 'One' })],
      drawing(boxes, {}, [box(-500, -500, 1000, 1000)]),
    );
    expect(frames.get('f')!.name).toEqual({ x: 0, y: -23, width: 24, height: 18 });
  });

  it('keeps notes off its name', () => {
    const { frames, notes } = layoutAnnotations(
      [frame('f', ['b'], { name: 'Phase one' }), note('n', { to: 'a' })],
      drawing({ a: box(200, -110), b: box(200, 0) }, {}, [
        box(310, -400, 900, 400),
        box(-900, -400, 1090, 400),
        box(200, -400, 100, 280),
      ]),
    );
    expect(apart(notes.get('n')!, frames.get('f')!.name!)).toBe(true);
  });
});
