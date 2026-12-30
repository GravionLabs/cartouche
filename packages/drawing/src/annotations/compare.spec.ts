import type { Annotation } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { diffAnnotations, mergeAnnotations } from './compare';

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

describe('diffAnnotations', () => {
  it('has one change for each note and frame that was removed, added or changed', () => {
    const from = [
      note('gone'),
      note('kept', { to: 'a' }),
      note('n', { to: 'a', color: 'red' }),
      frame('f', ['a'], { name: 'Old' }),
    ];
    const to = [
      note('kept', { to: 'a' }),
      note('n', { text: 'Ho', to: 'b' }),
      frame('f', ['b', 'a'], { name: 'New', color: 'teal' }),
      frame('fresh', ['a']),
    ];

    expect(diffAnnotations(from, to)).toEqual({
      positionsChanged: 0,
      changes: [
        { change: 'removed', element: 'note', name: 'Hi', id: 'gone' },
        { change: 'added', element: 'frame', name: 'fresh', id: 'fresh' },
        {
          change: 'changed',
          element: 'note',
          name: 'Ho',
          id: 'n',
          fields: [
            { field: 'text', old: 'Hi', new: 'Ho' },
            { field: 'to', old: 'a', new: 'b' },
            { field: 'color', old: 'red', new: null },
          ],
        },
        {
          change: 'changed',
          element: 'frame',
          name: 'New',
          id: 'f',
          fields: [
            { field: 'name', old: 'Old', new: 'New' },
            { field: 'color', old: null, new: 'teal' },
            { field: 'around', old: ['a'], new: ['a', 'b'] },
          ],
        },
      ],
    });
  });

  it('has none for another order of the list or of the members of a frame', () => {
    const [n, f] = [note('n'), frame('f', ['a', 'b'])];

    expect(diffAnnotations([n, f], [frame('f', ['b', 'a', 'b']), n])).toEqual({
      changes: [],
      positionsChanged: 0,
    });
  });

  it('takes a note that became a frame for another one', () => {
    const { changes } = diffAnnotations([note('x')], [frame('x', ['a'])]);

    expect(changes.map(({ change, element }) => `${change} ${element}`)).toEqual([
      'removed note',
      'added frame',
    ]);
  });

  it.each([
    ['its text on one line', ' First\n second ', 'First second'],
    ['the start of a long text', 'word '.repeat(40), 'word word word word word word word…'],
    ['its id without a text', ' \n', 'n'],
  ])('names a note by %s', (_, text, name) => {
    const [change] = diffAnnotations([], [note('n', { text })]).changes;

    expect(change!.name).toBe(name);
  });

  it('counts a changed position and lists it on request', () => {
    const from = [note('n', { position: { x: 0, y: 0 } }), note('m')];
    const to = [note('n', { position: { x: 9, y: 0 } }), note('m', { position: { x: 1, y: 1 } })];

    expect(diffAnnotations(from, to)).toEqual({ changes: [], positionsChanged: 2 });
    const listed = diffAnnotations(from, to, { positions: true });
    expect(listed.positionsChanged).toBe(2);
    expect(listed.changes.map(({ fields }) => fields)).toEqual([
      [{ field: 'position', old: { x: 0, y: 0 }, new: { x: 9, y: 0 } }],
      [{ field: 'position', old: null, new: { x: 1, y: 1 } }],
    ]);
  });
});

describe('mergeAnnotations', () => {
  /** `a` is still there, `b` was removed and has another id now, the rest was never there. */
  const back = {
    idOf: (id: string) => `${id}~`,
    targetOf: (id: string) => ({ a: 'a', b: 'b~' })[id],
  };
  const marked = (from: readonly Annotation[], to: readonly Annotation[]) => {
    const { annotations, marks } = mergeAnnotations(from, to, back);
    return annotations.map((annotation) => [annotation, marks.get(annotation)]);
  };

  it('puts what was removed back at its place, with what it led to', () => {
    const from = [note('k'), note('n', { to: 'b' }), frame('f', ['a', 'b', 'lost'])];
    const to = [note('k'), note('new')];

    expect(marked(from, to)).toEqual([
      [note('k'), undefined],
      [note('n~', { to: 'b~' }), 'removed'],
      [frame('f~', ['a', 'b~']), 'removed'],
      [note('new'), 'added'],
    ]);
  });

  it('gives no meaning to a target that the old diagram did not have', () => {
    expect(marked([note('n', { to: 'lost' }), frame('f', ['lost'])], [])).toEqual([
      [note('n~'), 'removed'],
    ]);
  });

  it('marks what changed as it is now, and not what only moved', () => {
    const from = [note('n'), note('m', { position: { x: 0, y: 0 } })];
    const to = [note('n', { color: 'red' }), note('m', { position: { x: 5, y: 5 } })];

    expect(marked(from, to)).toEqual([
      [to[0], 'changed'],
      [to[1], undefined],
    ]);
  });
});
