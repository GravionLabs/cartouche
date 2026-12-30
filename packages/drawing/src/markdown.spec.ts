import { describe, expect, it } from 'vitest';
import { annotationSection, withLineNames } from './markdown';

const names = new Map([
  ['a', 'Shop | Web'],
  ['b', 'Orders'],
]);

describe('annotationSection', () => {
  it('lists the notes with what they lead to and the frames with their elements', () => {
    expect(
      annotationSection(
        [
          { id: 'n', type: 'note', text: 'Old\n*code*', to: 'a' },
          { id: 'f', type: 'frame', name: 'Phase #1', around: ['a', 'b'] },
          { id: 'm', type: 'note', text: 'Alone' },
          { id: 'g', type: 'frame', around: ['b'] },
        ],
        names,
      ),
    ).toEqual([
      '## Notes and frames',
      '| Note | Leads to |\n| :-- | :-- |\n| Old \\*code\\* | Shop \\| Web |\n| Alone |  |',
      '| Frame | Elements |\n| :-- | :-- |\n| Phase \\#1 | Shop \\| Web, Orders |\n|  | Orders |',
    ]);
  });

  it('marks an unknown id', () => {
    expect(
      annotationSection(
        [
          { id: 'n', type: 'note', text: 'Lost', to: 'go_ne' },
          { id: 'f', type: 'frame', around: ['b', 'x'] },
        ],
        names,
      ),
    ).toEqual([
      '## Notes and frames',
      '| Note | Leads to |\n| :-- | :-- |\n| Lost | go\\_ne (unknown) |',
      '| Frame | Elements |\n| :-- | :-- |\n|  | Orders, x (unknown) |',
    ]);
  });

  it('has only the table that has a row', () => {
    expect(annotationSection([{ id: 'n', type: 'note', text: 'Note' }], names)).toEqual([
      '## Notes and frames',
      '| Note | Leads to |\n| :-- | :-- |\n| Note |  |',
    ]);
    expect(annotationSection([{ id: 'f', type: 'frame', around: ['b'] }], names)).toEqual([
      '## Notes and frames',
      '| Frame | Elements |\n| :-- | :-- |\n|  | Orders |',
    ]);
  });

  it.each([undefined, []])('is nothing without annotations: %o', (annotations) => {
    expect(annotationSection(annotations, names)).toEqual([]);
  });
});

describe('withLineNames', () => {
  const lines = [
    { id: 'said', from: 'a', to: 'b', text: 'buys' },
    { id: 'blank', from: 'a', to: 'b', text: ' ' },
    { id: 'lost', from: 'a', to: 'gone' },
  ];

  it('names a line by its text, or else by what it connects', () => {
    expect(withLineNames(names, lines, (line) => line.text)).toEqual(
      new Map([
        ...names,
        ['said', 'buys'],
        ['blank', 'Shop | Web → Orders'],
        ['lost', 'Shop | Web → gone (unknown)'],
      ]),
    );
  });

  it('names lines without texts by what they connect', () => {
    expect(withLineNames(names, lines).get('said')).toBe('Shop | Web → Orders');
  });
});
