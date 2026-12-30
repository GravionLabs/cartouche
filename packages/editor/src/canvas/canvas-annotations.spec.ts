import type { Annotation, AnnotationLayout } from '@gravionlabs/cartouche-format';
import { annotationBoxes, annotationTexts } from './canvas-annotations';

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

const NAMES = new Map<string, string | undefined>([
  ['order', 'Class Order'],
  ['line', 'Class Line'],
  ['bare', undefined],
]);
const known = ['order', 'line', 'bare', 'folded'];
const elements = {
  names: NAMES,
  has: (id: string) => known.includes(id),
  isHidden: (id: string) => id === 'folded',
};
const layout = (places: Partial<AnnotationLayout>): AnnotationLayout => ({
  frames: new Map(),
  notes: new Map(),
  lines: new Map(),
  ...places,
});

describe('annotationBoxes', () => {
  it('puts a note where the layout has it, with its line from its own corner', () => {
    const { notes, frames } = annotationBoxes(
      [{ id: 'why', type: 'note', text: 'Because\n\n  of it', to: 'order', color: 'teal' }],
      layout({
        notes: new Map([['why', box(200, 40, 100, 30)]]),
        lines: new Map([
          [
            'why',
            [
              { x: 200, y: 55 },
              { x: 150, y: 60 },
            ],
          ],
        ]),
      }),
      elements,
    );

    expect(frames).toEqual([]);
    expect(notes).toEqual([
      {
        id: 'why',
        label: 'Note on Class Order: Because\n\n  of it',
        position: { x: 200, y: 40 },
        size: { width: 100, height: 30 },
        accent: 'var(--h-teal-500)',
        text: 'Because\nof it',
        line: { from: { x: 0, y: 15 }, to: { x: -50, y: 20 } },
      },
    ]);
  });

  it('puts the larger frames first, each with its name from its own corner', () => {
    const { frames } = annotationBoxes(
      [
        { id: 'inner', type: 'frame', around: ['order'] },
        {
          id: 'outer',
          type: 'frame',
          name: 'Phase 1',
          color: '#123456',
          around: ['order', 'line'],
        },
      ],
      layout({
        frames: new Map([
          ['inner', { box: box(20, 40, 50, 50) }],
          ['outer', { box: box(10, 10, 300, 200), name: box(20, 15, 56, 18) }],
        ]),
      }),
      elements,
    );

    expect(frames).toEqual([
      {
        id: 'outer',
        label: 'Frame Phase 1, around Class Order; Class Line',
        position: { x: 10, y: 10 },
        size: { width: 300, height: 200 },
        accent: '#123456',
        name: { text: 'Phase 1', x: 10, y: 5, width: 56, height: 18 },
      },
      {
        id: 'inner',
        label: 'Frame around Class Order',
        position: { x: 20, y: 40 },
        size: { width: 50, height: 50 },
        accent: 'var(--h-primary-color)',
      },
    ]);
  });

  it.each<[string, Annotation, string[]]>([
    ['a note on nothing', { id: 'a', type: 'note', text: 'Free' }, ['Note: Free']],
    [
      'a note on an unknown element',
      { id: 'a', type: 'note', text: 'Lost', to: 'gone' },
      ['Note: Lost'],
    ],
    ['a note on a hidden element', { id: 'a', type: 'note', text: 'Hidden', to: 'folded' }, []],
    [
      'an element without a name by its id',
      { id: 'a', type: 'note', text: 'x', to: 'bare' },
      ['Note on bare: x'],
    ],
    [
      'a frame around repeated, unknown and hidden elements',
      { id: 'a', type: 'frame', around: ['order', 'order', 'gone', 'folded'] },
      ['Frame around Class Order'],
    ],
    ['a frame around hidden elements only', { id: 'a', type: 'frame', around: ['folded'] }, []],
  ])('names %s', (_, annotation, labels) => {
    const at = box(0, 0, 10, 10);
    const { notes, frames } = annotationBoxes(
      [annotation],
      layout({ notes: new Map([['a', at]]), frames: new Map([['a', { box: at }]]) }),
      elements,
    );

    expect([...notes, ...frames].map(({ label }) => label)).toEqual(labels);
  });

  it('leaves out what the layout has no place for', () => {
    const list: Annotation[] = [
      { id: 'a', type: 'note', text: 'x' },
      { id: 'b', type: 'frame', around: ['order'] },
    ];

    expect(annotationBoxes(list, layout({}), elements)).toEqual({ frames: [], notes: [] });
  });
});

describe('annotationTexts', () => {
  const texts = (list: readonly Annotation[]) =>
    annotationTexts({ list: () => list, replace: (m) => m, targets: () => ['order'] }, {});

  it('has the text of a note and the name of a frame', () => {
    expect(
      texts([
        { id: 'a', type: 'note', text: 'Because' },
        { id: 'b', type: 'frame', name: 'Phase 1', around: ['order'] },
      ]),
    ).toEqual([
      { id: 'a', texts: ['Because'] },
      { id: 'b', texts: ['Phase 1'] },
    ]);
  });

  it('leaves out frames without a name and those that are not drawn', () => {
    expect(
      texts([
        { id: 'a', type: 'frame', around: ['order'] },
        { id: 'b', type: 'frame', name: 'Lost', around: ['gone'] },
      ]),
    ).toEqual([]);
    expect(texts([])).toEqual([]);
  });
});
