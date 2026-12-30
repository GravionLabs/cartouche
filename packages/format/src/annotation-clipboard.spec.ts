import { describe, expect, it } from 'vitest';
import {
  copiedAnnotations,
  cutAnnotations,
  framedIds,
  partAnnotations,
  pastedAnnotations,
} from './annotation-clipboard';
import { type Annotated, type Annotation, annotationSupport } from './annotations';
import type { Point, Rect } from './point';

interface Boxes extends Annotated {
  readonly boxes: readonly string[];
}

const free = annotationSupport<Boxes>(({ boxes }) => boxes);
const linked = { ...free, linkedNotesOnly: true };

const boxes = (names: string, ...annotations: Annotation[]): Boxes => ({
  boxes: names.split(''),
  ...(annotations.length > 0 && { annotations }),
});
const note = (id: string, to?: string, position?: Point): Annotation => ({
  id,
  type: 'note',
  text: `Text of ${id}`,
  ...(to !== undefined && { to }),
  ...(position && { position }),
});
const frame = (id: string, around: string): Annotation => ({
  id,
  type: 'frame',
  around: around.split(''),
});
const rect = (x: number, y: number): Rect => ({ x, y, width: 100, height: 40 });
const rects = (places: Record<string, Rect>) => new Map(Object.entries(places));

describe('framedIds', () => {
  const model = boxes('abc', frame('f', 'ab'), frame('g', 'c'), note('n', 'c'));

  it('adds the elements of the selected frames, each once', () => {
    expect(framedIds(free, model, ['f', 'a'])).toEqual(['f', 'a', 'b']);
  });

  it('leaves a selection without a frame as it is', () => {
    const ids = ['a', 'n'];
    expect(framedIds(free, model, ids)).toBe(ids);
  });
});

describe('copiedAnnotations', () => {
  const copied = (model: Boxes, selected: string[], taken: string, support = free) =>
    copiedAnnotations(support, model, {
      selected,
      taken: taken.split(''),
      places: rects({ n: rect(10, 20), m: rect(30, 40) }),
    });

  it('takes the notes that lead to a taken element, as they are', () => {
    const model = boxes('ab', note('n', 'a'), note('m', 'b'), note('loose'));
    expect(copied(model, ['a'], 'a')).toEqual([note('n', 'a')]);
  });

  it('takes a frame only when all of its elements are taken', () => {
    const model = boxes('abc', frame('f', 'ab'), frame('g', 'bc'));
    expect(copied(model, ['a', 'b'], 'ab')).toEqual([frame('f', 'ab')]);
  });

  it('does not miss a name in a frame that is no element, and leaves it out', () => {
    expect(copied(boxes('a', frame('f', 'ax')), ['a'], 'a')).toEqual([frame('f', 'a')]);
  });

  it('takes a selected frame with those of its elements that are taken', () => {
    const model = boxes('ab', frame('f', 'ab'));
    expect(copied(model, ['f'], 'a')).toEqual([frame('f', 'a')]);
    expect(copied(model, ['f'], '')).toEqual([]);
  });

  it('takes a selected note without its element as a free one, where it is drawn', () => {
    const model = boxes('a', note('n', 'a'), note('m'));
    expect(copied(model, ['n', 'm'], '')).toEqual([
      note('n', undefined, { x: 10, y: 20 }),
      note('m', undefined, { x: 30, y: 40 }),
    ]);
  });

  it('takes no note without its element where a kind has linked notes only', () => {
    const model = boxes('ab', note('n', 'a'), note('m', 'b'));
    expect(copied(model, ['n', 'b'], 'b', linked)).toEqual([note('m', 'b')]);
  });
});

describe('partAnnotations', () => {
  const part = { selected: ['a'], taken: ['a'], places: rects({ n: rect(10, 20) }) };
  const model = boxes('a', note('n', 'a'));

  it('has every note where the whole diagram draws it', () => {
    expect(partAnnotations(free, model, part)).toEqual([note('n', 'a', { x: 10, y: 20 })]);
  });

  it('gives no position where notes have none', () => {
    expect(partAnnotations(linked, model, part)).toEqual([note('n', 'a')]);
  });
});

describe('cutAnnotations', () => {
  it('removes the copied ones whose elements are gone, and those selected', () => {
    const list = [note('n', 'a'), note('m', 'b'), note('other', 'b'), frame('f', 'a')];
    const after = cutAnnotations(free, boxes('ab', ...list), boxes('b', ...list), {
      copied: ['n', 'm', 'f'],
      selected: ['a', 'm'],
    });
    expect(after).toEqual(boxes('b', note('other', 'b')));
  });

  it('keeps one about an element that was copied and stays', () => {
    const list = [note('n', 'b'), frame('f', 'ab')];
    const cut = boxes('b', ...list);
    const how = { copied: ['n', 'f'], selected: ['a'] };
    expect(cutAnnotations(free, boxes('ab', ...list), cut, how)).toBe(cut);
  });

  it('leaves the model as it is when none was copied', () => {
    const cut = boxes('b', note('n', 'a'));
    const how = { copied: [], selected: ['a'] };
    expect(cutAnnotations(free, boxes('ab', note('n', 'a')), cut, how)).toBe(cut);
  });
});

describe('pastedAnnotations', () => {
  /** `a` and `b` are pasted as `c` and `d`; the automatic layout has put them apart. */
  const pasted = {
    idOf: new Map([
      ['a', 'c'],
      ['b', 'd'],
    ]),
    from: rects({ a: rect(0, 0), b: rect(200, 0) }),
    to: rects({ a: rect(0, 0), b: rect(200, 0), c: rect(0, 500), d: rect(300, 700) }),
  };

  it('names the pasted elements under ids of its own', () => {
    const model = boxes('abcd', note('note-1', 'a'), frame('f', 'ab'));
    const result = pastedAnnotations(free, model, model.annotations!, pasted);

    expect(result.added).toEqual([
      { ...note('note-1', 'c'), id: 'note-2' },
      { ...frame('f', 'cd'), id: 'frame-1' },
    ]);
    expect(result.model.annotations).toEqual([...model.annotations!, ...result.added]);
  });

  it('puts a note as far from its element as the original, a free one as from the first', () => {
    const copy = [
      note('n', 'a', { x: -150, y: 10 }),
      note('m', 'b', { x: 320, y: -60 }),
      note('l', undefined, { x: 0, y: 90 }),
      note('o', 'a'),
    ];
    const { added } = pastedAnnotations(free, boxes('abcd'), copy, pasted);
    expect(added.map((one) => one.type === 'note' && one.position)).toEqual([
      { x: -150, y: 510 },
      { x: 420, y: 640 },
      { x: 0, y: 590 },
      undefined,
    ]);
  });

  it('leaves out what is about elements that were not pasted', () => {
    const copy = [note('n', 'x'), frame('f', 'x'), frame('g', 'ax')];
    const { added } = pastedAnnotations(free, boxes('abcd'), copy, pasted);
    expect(added).toEqual([{ ...frame('g', 'c'), id: 'frame-1' }]);
  });

  describe('of free notes alone', () => {
    const copy = [note('n', undefined, { x: 0, y: 0 }), note('m', undefined, { x: 0, y: 60 })];
    const from = rects({ n: rect(0, 0), m: rect(0, 60) });

    it('goes beside the originals', () => {
      const model = boxes('', ...copy);
      const { added } = pastedAnnotations(free, model, copy, {
        idOf: new Map(),
        from,
        to: from,
        obstacles: [...from.values()],
        middle: { x: 900, y: 900 },
      });
      expect(added).toMatchObject([
        { id: 'note-1', position: { x: 140, y: 0 } },
        { id: 'note-2', position: { x: 140, y: 60 } },
      ]);
    });

    it('goes around the middle without them, over nothing that is there', () => {
      const paste = (obstacles: Rect[]) =>
        pastedAnnotations(free, boxes(''), copy, {
          idOf: new Map(),
          from,
          to: new Map(),
          obstacles,
          middle: { x: 500, y: 500 },
        }).added;
      expect(paste([])).toMatchObject([
        { position: { x: 450, y: 450 } },
        { position: { x: 450, y: 510 } },
      ]);
      const [first] = paste([rect(450, 450)]);
      expect(first).not.toMatchObject({ position: { x: 450, y: 450 } });
    });
  });
});
