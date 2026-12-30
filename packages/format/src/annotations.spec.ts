import { describe, expect, it } from 'vitest';
import {
  type Annotation,
  annotationEntries,
  annotationFindings,
  annotationIds,
  readAnnotations,
} from './annotations';
import { idReader } from './checks';
import { DiagramFormatError, formatPath } from './errors';

const read = (value: unknown) => readAnnotations(value, idReader());

const NOTE = { id: 'n', type: 'note', text: 'Why' };
const FRAME = { id: 'f', type: 'frame', around: ['a'] };

/** The path of the error that reading the list gives. */
const refusal = (value: unknown, id = idReader()): string => {
  try {
    readAnnotations(value, id);
  } catch (error) {
    if (error instanceof DiagramFormatError) return formatPath(error.path);
    throw error;
  }
  throw new Error('It was read.');
};

describe('readAnnotations', () => {
  it('reads notes and frames in their order', () => {
    const full = [
      { ...FRAME, name: 'Phase 1', color: 'teal', around: ['a', 'b'] },
      { ...NOTE, to: 'a', color: '#aabbcc', position: { x: 1.4, y: -2 } },
    ];
    expect(read(full)).toStrictEqual([
      { id: 'f', type: 'frame', name: 'Phase 1', color: 'teal', around: ['a', 'b'] },
      {
        id: 'n',
        type: 'note',
        text: 'Why',
        to: 'a',
        color: '#aabbcc',
        position: { x: 1, y: -2 },
      },
    ]);
  });

  it.each([[undefined], [[]]])('gives none for %j', (value) => {
    expect(read(value)).toBeUndefined();
  });

  it('takes an empty optional text for none', () => {
    expect(read([{ ...NOTE, to: '' }])).toStrictEqual([NOTE]);
    expect(read([{ ...FRAME, name: '' }])).toStrictEqual([FRAME]);
  });

  it.each<[string, unknown, string]>([
    ['a value that is no list', {}, 'annotations'],
    ['an entry that is no mapping', ['n'], 'annotations[0]'],
    ['an unknown field', [{ ...NOTE, other: 1 }], 'annotations[0].other'],
    ['a field of a frame in a note', [{ ...NOTE, around: ['a'] }], 'annotations[0].around'],
    ['a field of a note in a frame', [NOTE, { ...FRAME, to: 'a' }], 'annotations[1].to'],
    ['a missing text', [{ id: 'n', type: 'note' }], 'annotations[0].text'],
    ['an empty text', [{ ...NOTE, text: '' }], 'annotations[0].text'],
    ['a missing around', [{ id: 'f', type: 'frame' }], 'annotations[0].around'],
    ['an empty around', [{ ...FRAME, around: [] }], 'annotations[0].around'],
    ['an empty id in around', [{ ...FRAME, around: ['a', ''] }], 'annotations[0].around[1]'],
    ['a missing type', [{ id: 'n', text: 'Why' }], 'annotations[0].type'],
    ['an unknown type', [{ ...NOTE, type: 'arrow' }], 'annotations[0].type'],
    ['a wrong color of a note', [{ ...NOTE, color: 'mauve' }], 'annotations[0].color'],
    ['a wrong color of a frame', [{ ...FRAME, color: '#fff' }], 'annotations[0].color'],
    ['half a position', [{ ...NOTE, position: { x: 1 } }], 'annotations[0].position.y'],
    ['a missing id', [{ type: 'note', text: 'Why' }], 'annotations[0].id'],
    ['an id that another annotation has', [NOTE, { ...FRAME, id: 'n' }], 'annotations[1].id'],
  ])('refuses %s with its path', (_what, value, path) => {
    expect(refusal(value)).toBe(path);
  });

  it('refuses an id that an element of the document has', () => {
    const id = idReader();
    id({ id: 'n' }, ['classes', 0]);
    expect(refusal([NOTE], id)).toBe('annotations[0].id');
  });
});

describe('readAnnotations for a kind with linked notes only', () => {
  const linked = (value: unknown) => readAnnotations(value, idReader(), { linkedNotesOnly: true });

  it('reads a note with a target and a frame', () => {
    const list = [{ ...NOTE, to: 'a', color: 'red' }, FRAME];
    expect(linked(list)).toStrictEqual(list);
  });

  it.each<[string, object, string]>([
    [
      'without a target',
      NOTE,
      'annotations[1].to must be the id of an element: every note of this diagram leads to one',
    ],
    [
      'with an empty target',
      { ...NOTE, to: '' },
      'annotations[1].to must be the id of an element: every note of this diagram leads to one',
    ],
    [
      'with a position',
      { ...NOTE, to: 'a', position: { x: 1, y: 2 } },
      'annotations[1].position must be left out: a note of this diagram is placed automatically beside the element in "to"',
    ],
  ])('refuses a note %s and says what to do', (_what, note, message) => {
    expect(() => linked([FRAME, note])).toThrow(message);
  });
});

describe('annotationEntries', () => {
  it('writes the fields in the order of the file and leaves out what is unset', () => {
    const annotations: Annotation[] = [
      { position: { y: 2.6, x: -0.4 }, color: 'red', to: 'a', text: 'Why', type: 'note', id: 'n' },
      { around: ['b', 'a'], color: 'teal', name: 'Phase 1', type: 'frame', id: 'f' },
      { around: ['a'], name: '', type: 'frame', id: 'g' },
    ];
    // As text, which keeps the order of the keys.
    expect(JSON.stringify(annotationEntries({ annotations }))).toBe(
      '[{"id":"n","type":"note","text":"Why","to":"a","color":"red","position":{"x":0,"y":3}},' +
        '{"id":"f","type":"frame","name":"Phase 1","color":"teal","around":["b","a"]},' +
        '{"id":"g","type":"frame","around":["a"]}]',
    );
  });

  it('has nothing to write without a list', () => {
    expect(annotationEntries({})).toBeUndefined();
  });
});

describe('annotationFindings', () => {
  const found = (annotations: Annotation[]) =>
    annotationFindings({ annotations }, ['a', 'b']).map(({ severity, code, elementId, path }) => [
      severity,
      code,
      elementId,
      formatPath(path),
    ]);

  it('has nothing to say about known elements, a free note or no list', () => {
    expect(
      found([
        { id: 'n', type: 'note', text: 'Why' },
        { id: 'm', type: 'note', text: 'Why', to: 'a' },
        { id: 'f', type: 'frame', around: ['a', 'b'] },
        { id: 'g', type: 'frame', around: ['a'] },
      ]),
    ).toEqual([]);
    expect(annotationFindings({}, [])).toEqual([]);
  });

  it('reports unknown and repeated ids at their places', () => {
    expect(
      found([
        { id: 'n', type: 'note', text: 'Why', to: 'x' },
        { id: 'f', type: 'frame', around: ['a', 'x', 'a', 'x', 'a'] },
      ]),
    ).toEqual([
      ['error', 'unknown-note-target', 'n', 'annotations[0].to'],
      ['error', 'unknown-frame-element', 'f', 'annotations[1].around[1]'],
      ['warning', 'repeated-frame-element', 'f', 'annotations[1].around[2]'],
      ['warning', 'repeated-frame-element', 'f', 'annotations[1].around[3]'],
      ['warning', 'repeated-frame-element', 'f', 'annotations[1].around[4]'],
    ]);
  });

  it('does not take a note or frame for an element', () => {
    expect(
      found([
        { id: 'n', type: 'note', text: 'Why', to: 'f' },
        { id: 'f', type: 'frame', around: ['n'] },
      ]).map(([, code]) => code),
    ).toEqual(['unknown-note-target', 'unknown-frame-element']);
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
