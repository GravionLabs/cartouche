import { describe, expect, it } from 'vitest';
import {
  addFrame,
  addNote,
  annotationIds,
  changeAnnotation,
  clearNotePositions,
  hasPlacedNotes,
  moveNotes,
  removeAnnotations,
  withoutDangling,
} from './annotation-edits';
import { type Annotated, type Annotation, annotationSupport } from './annotations';

interface Boxes extends Annotated {
  readonly boxes: readonly string[];
}

const free = annotationSupport<Boxes>(({ boxes }) => boxes);
const linked = { ...free, linkedNotesOnly: true };

const boxes = (names: string, ...annotations: Annotation[]): Boxes => ({
  boxes: names.split(''),
  ...(annotations.length > 0 && { annotations }),
});
const note = (id: string, to?: string): Annotation => ({
  id,
  type: 'note',
  text: 'Why',
  ...(to !== undefined && { to }),
});
const placed: Annotation = {
  id: 'n',
  type: 'note',
  text: 'Why',
  to: 'a',
  position: { x: 3, y: 4 },
};
const frame = (id: string, around: string): Annotation => ({
  id,
  type: 'frame',
  around: around.split(''),
});

describe('addNote', () => {
  it('adds a linked note after the others, with an id that nothing has or names', () => {
    const model = boxes('ab', note('note-1'), frame('f', 'a'), note('n', 'note-2'));
    const { model: after, id } = addNote(free, model, { text: 'New', to: 'b' });
    expect(id).toBe('note-3');
    expect(after).toStrictEqual({
      ...model,
      annotations: [...model.annotations!, { id: 'note-3', type: 'note', text: 'New', to: 'b' }],
    });
    expect(model.annotations).toHaveLength(3);
  });

  it('adds a free note at a place, also to an empty model', () => {
    expect(addNote(free, boxes(''), { text: 'New', position: { x: 1, y: 2 } }).model).toStrictEqual(
      {
        boxes: [],
        annotations: [{ id: 'note-1', type: 'note', text: 'New', position: { x: 1, y: 2 } }],
      },
    );
  });

  it('adds nothing for an unknown element', () => {
    const model = boxes('a');
    const result = addNote(free, model, { text: 'New', to: 'x' });
    expect(result).toEqual({ model });
    expect(result.model).toBe(model);
  });

  it('adds only linked notes without a place where the kind has no others', () => {
    const model = boxes('a');
    expect(addNote(linked, model, { text: 'New' }).model).toBe(model);
    expect(
      addNote(linked, model, { text: 'New', to: 'a', position: { x: 1, y: 2 } }).model.annotations,
    ).toStrictEqual([{ id: 'note-1', type: 'note', text: 'New', to: 'a' }]);
  });
});

describe('addFrame', () => {
  it('goes around the elements among the ids, each once', () => {
    const model = boxes('abc', note('n'));
    const { model: after, id } = addFrame(free, model, ['c', 'n', 'a', 'x', 'c']);
    expect(id).toBe('frame-1');
    expect(after.annotations).toStrictEqual([note('n'), frame('frame-1', 'ca')]);
  });

  it.each([[[]], [['n', 'x']]])('adds nothing around %j', (ids) => {
    const model = boxes('a', note('n'));
    expect(addFrame(free, model, ids)).toEqual({ model });
  });
});

describe('moveNotes', () => {
  it('moves the named notes alone, to whole pixels', () => {
    const model = boxes('a', note('n', 'a'), note('m'), note('o'));
    const moves = [
      { id: 'n', position: { x: 3.4, y: -0.2 } },
      { id: 'o', position: { x: 5, y: 6 } },
    ];
    expect(moveNotes(free, model, moves).annotations).toStrictEqual([
      { ...note('n', 'a'), position: { x: 3, y: 0 } },
      note('m'),
      { ...note('o'), position: { x: 5, y: 6 } },
    ]);
  });

  it('leaves the model for a frame, an unknown id, the same place and a kind that places notes itself', () => {
    const model = boxes('a', placed, frame('f', 'a'));
    const to = (id: string, x = 0) => [{ id, position: { x, y: 4 } }];
    expect(moveNotes(free, model, [])).toBe(model);
    expect(moveNotes(free, model, to('f'))).toBe(model);
    expect(moveNotes(free, model, to('x'))).toBe(model);
    expect(moveNotes(free, model, to('n', 3.3))).toBe(model);
    expect(moveNotes(linked, model, to('n'))).toBe(model);
  });
});

describe('clearNotePositions', () => {
  it('leaves every note to the layout', () => {
    const model = boxes('a', placed, frame('f', 'a'));
    expect(hasPlacedNotes(free, model)).toBe(true);
    const cleared = clearNotePositions(free, model);
    expect(cleared).toStrictEqual(boxes('a', note('n', 'a'), frame('f', 'a')));
    expect(hasPlacedNotes(free, cleared)).toBe(false);
    expect(clearNotePositions(free, cleared)).toBe(cleared);
  });
});

describe('removeAnnotations', () => {
  it('removes notes and frames and leaves their elements', () => {
    const model = boxes('ab', note('n', 'a'), frame('f', 'ab'), note('m'));
    expect(removeAnnotations(free, model, ['n', 'f', 'a'])).toStrictEqual(boxes('ab', note('m')));
    expect(removeAnnotations(free, model, ['n', 'f', 'm'])).toStrictEqual(boxes('ab'));
  });

  it('leaves the model when none is named', () => {
    const model = boxes('a', note('n'));
    expect(removeAnnotations(free, model, ['a', 'x'])).toBe(model);
  });
});

describe('withoutDangling', () => {
  const after = (support: typeof free, names: string, model: Boxes) =>
    withoutDangling({ annotations: support }, model, { ...model, boxes: names.split('') });

  it('leaves the note of a removed element without a line, everything else as it was', () => {
    const placed: Annotation = {
      id: 'n',
      type: 'note',
      text: 'Why',
      to: 'a',
      color: 'red',
      position: { x: 1, y: 2 },
    };
    expect(after(free, 'b', boxes('ab', placed, note('m', 'b')))).toStrictEqual(
      boxes(
        'b',
        { id: 'n', type: 'note', text: 'Why', color: 'red', position: { x: 1, y: 2 } },
        note('m', 'b'),
      ),
    );
  });

  it('takes the element out of its frames, and a frame without one goes', () => {
    const model = boxes('abc', frame('f', 'aba'), frame('g', 'a'), frame('h', 'bc'));
    expect(after(free, 'bc', model)).toStrictEqual(boxes('bc', frame('f', 'b'), frame('h', 'bc')));
    expect(after(free, '', model)).toStrictEqual(boxes(''));
  });

  it('removes a linked note with its element where the kind has no others', () => {
    expect(after(linked, 'b', boxes('ab', note('n', 'a'), note('m', 'b')))).toStrictEqual(
      boxes('b', note('m', 'b')),
    );
  });

  it('does not touch an id that was unknown before', () => {
    const model = boxes('ab', note('n', 'x'), frame('f', 'xa'), frame('g', 'x'));
    expect(after(free, 'b', model)).toStrictEqual(
      boxes('b', note('n', 'x'), frame('f', 'x'), frame('g', 'x')),
    );
    expect(after(linked, 'b', model).annotations).toContainEqual(note('n', 'x'));
  });

  it('gives the edited model itself when nothing it names is gone', () => {
    const before = boxes('abc', note('n', 'a'), frame('f', 'b'));
    const next = { ...before, boxes: ['a', 'b'] };
    expect(withoutDangling({ annotations: free }, before, next)).toBe(next);
    expect(withoutDangling({}, before, { ...before, boxes: [] }).annotations).toHaveLength(2);
  });
});

describe('changeAnnotation', () => {
  const model = boxes('abc', note('n', 'a'), frame('f', 'ab'));
  const change = (id: string, changes: Parameters<typeof changeAnnotation>[3], support = free) =>
    changeAnnotation(support, model, id, changes);

  it('sets the fields of a note and leaves the others as they are', () => {
    expect(change('n', { text: 'Two\nlines', color: 'red', to: 'c' }).annotations).toStrictEqual([
      { id: 'n', type: 'note', text: 'Two\nlines', color: 'red', to: 'c' },
      frame('f', 'ab'),
    ]);
  });

  it('sets the name, color and elements of a frame', () => {
    expect(
      change('f', { name: 'Core', color: 'red', around: ['b', 'c'] }).annotations![1],
    ).toStrictEqual({ id: 'f', type: 'frame', around: ['b', 'c'], name: 'Core', color: 'red' });
  });

  it('removes what is set to undefined', () => {
    expect(change('n', { to: undefined }).annotations![0]).toStrictEqual(note('n'));
    const named = change('f', { name: 'Core' });
    expect(changeAnnotation(free, named, 'f', { name: undefined })).toStrictEqual(model);
  });

  it.each<[string, string, Parameters<typeof changeAnnotation>[3]]>([
    ['an unknown id', 'x', { color: 'red' }],
    ['no change', 'n', { text: 'Why', to: 'a', color: undefined }],
    ['the same elements', 'f', { around: ['a', 'b'] }],
    ['a field of the other type', 'n', { name: 'Core', around: ['c'] }],
    ['an empty text', 'n', { text: ' \n ', color: 'red' }],
    ['a target that is no element', 'n', { to: 'f' }],
    ['a frame without elements', 'f', { around: [] }],
    ['a new element that is none', 'f', { around: ['a', 'x'] }],
  ])('gives the same model for %s', (_, id, changes) => {
    expect(change(id, changes)).toBe(model);
  });

  it('keeps an element of a frame that was unknown before, and takes it out', () => {
    const dangling = boxes('a', frame('f', 'ax'));
    expect(changeAnnotation(free, dangling, 'f', { around: ['a'] }).annotations).toStrictEqual([
      frame('f', 'a'),
    ]);
  });

  it('keeps the line of a note where the kind has linked notes only', () => {
    expect(change('n', { to: undefined }, linked)).toBe(model);
    expect(change('n', { to: 'b' }, linked)).not.toBe(model);
  });
});

describe('annotationIds', () => {
  it('gives the ids of the annotations and those they name', () => {
    expect(
      annotationIds({
        annotations: [
          { id: 'n', type: 'note', text: 'Why' },
          { id: 'm', type: 'note', text: 'Why', to: 'a' },
          { id: 'f', type: 'frame', around: ['b', 'c'] },
        ],
      }),
    ).toEqual(['n', 'm', 'a', 'f', 'b', 'c']);
    expect(annotationIds({})).toEqual([]);
  });
});
