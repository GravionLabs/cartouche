import { describe, expect, it } from 'vitest';
import { DiagramFormatError, DiagramVersionError } from '@gravionlabs/cartouche-format';
import { c4DiagramKind, parseC4Diagram } from '@gravionlabs/cartouche-c4';

const HEAD = 'kind: c4-diagram\nversion: 1\nname: A\n';

/** The error of a text that must be refused. */
function refusal(text: string): DiagramFormatError {
  let error: unknown;
  try {
    parseC4Diagram(text);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(DiagramFormatError);
  return error as DiagramFormatError;
}

describe('parseC4Diagram', () => {
  it('gives a minimal document empty lists and no other fields', () => {
    expect(parseC4Diagram(HEAD)).toStrictEqual({
      kind: 'c4-diagram',
      version: 1,
      name: 'A',
      elements: [],
      relations: [],
    });
  });

  it('reads every field', () => {
    const diagram = parseC4Diagram(
      `${HEAD}description: d\ndirection: left-right\nspacing: compact\nelements:\n` +
        '  - {id: u, type: person, name: U, external: true}\n' +
        '  - {id: b, type: boundary, name: B}\n' +
        '  - {id: c, type: container, name: C, technology: Go, shape: database, description: x, color: red, position: {x: 1.4, y: -2}, parent: b}\n' +
        '  - {id: s, name: S}\n' +
        'relations:\n  - {id: r, from: u, to: c, text: reads, technology: HTTPS}\n',
    );
    expect(diagram).toStrictEqual({
      kind: 'c4-diagram',
      version: 1,
      name: 'A',
      description: 'd',
      direction: 'left-right',
      spacing: 'compact',
      elements: [
        { id: 'u', type: 'person', name: 'U', external: true },
        { id: 'b', type: 'boundary', name: 'B' },
        {
          id: 'c',
          type: 'container',
          name: 'C',
          technology: 'Go',
          shape: 'database',
          description: 'x',
          color: 'red',
          position: { x: 1, y: -2 },
          parent: 'b',
        },
        { id: 's', type: 'system', name: 'S' },
      ],
      relations: [{ id: 'r', from: 'u', to: 'c', text: 'reads', technology: 'HTTPS' }],
    });
  });

  it('takes the defaults and empty texts as not set', () => {
    const diagram = parseC4Diagram(
      `${HEAD}description: ''\nelements:\n` +
        "  - {id: c, type: container, name: C, shape: application, technology: '', external: false, parent: ''}\n" +
        "relations:\n  - {id: r, from: c, to: c, text: '', technology: ''}\n",
    );
    expect(diagram).toStrictEqual({
      kind: 'c4-diagram',
      version: 1,
      name: 'A',
      elements: [{ id: 'c', type: 'container', name: 'C' }],
      relations: [{ id: 'r', from: 'c', to: 'c' }],
    });
  });

  it('keeps the position of an empty boundary and of another element that others lie in', () => {
    const diagram = parseC4Diagram(
      `${HEAD}elements:\n  - {id: b, type: boundary, name: B, position: {x: 1, y: 2}}\n` +
        '  - {id: s, name: S, position: {x: 3, y: 4}}\n  - {id: c, name: C, parent: s}\n',
    );
    expect(diagram.elements.map((e) => e.position)).toEqual([
      { x: 1, y: 2 },
      { x: 3, y: 4 },
      undefined,
    ]);
  });

  it('opens what names nothing or what does not fit', () => {
    const diagram = parseC4Diagram(
      `${HEAD}elements:\n  - {id: a, name: A, parent: b}\n  - {id: b, name: B, parent: a}\n` +
        '  - {id: c, name: C, parent: nowhere}\nrelations:\n  - {id: r, from: gone, to: missing}\n',
    );
    expect(diagram.elements).toHaveLength(3);
    expect(diagram.relations[0]).toEqual({ id: 'r', from: 'gone', to: 'missing' });
  });

  it.each<[string, string, (string | number)[], RegExp]>([
    ['another kind', 'kind: other\nversion: 1\nname: A', ['kind'], /must be "c4-diagram"/],
    ['no name', 'kind: c4-diagram\nversion: 1', ['name'], /name must be a text/],
    ['a level', `${HEAD}level: context`, ['level'], /level is not a known field/],
    ['a list that is none', `${HEAD}elements: {}`, ['elements'], /elements must be a list/],
    ['an element without id', `${HEAD}elements: [{name: E}]`, ['elements', 0, 'id'], /not empty/],
    ['an element without name', `${HEAD}elements: [{id: e}]`, ['elements', 0, 'name'], /not empty/],
    [
      'an unknown type',
      `${HEAD}elements: [{id: e, name: E, type: component}]`,
      ['elements', 0, 'type'],
      /must be one of person, system, container, boundary/,
    ],
    [
      'a technology of a system',
      `${HEAD}elements: [{id: e, name: E, technology: Go}]`,
      ['elements', 0, 'technology'],
      /only a container/,
    ],
    [
      'an empty technology of a person',
      `${HEAD}elements: [{id: e, name: E, type: person, technology: ''}]`,
      ['elements', 0, 'technology'],
      /only a container/,
    ],
    [
      'the default shape of a boundary',
      `${HEAD}elements: [{id: e, name: E, type: boundary, shape: application}]`,
      ['elements', 0, 'shape'],
      /only a container/,
    ],
    [
      'an unknown shape',
      `${HEAD}elements: [{id: e, name: E, type: container, shape: cloud}]`,
      ['elements', 0, 'shape'],
      /must be one of application, database, queue/,
    ],
    [
      'a text as external',
      `${HEAD}elements: [{id: e, name: E, external: 'yes'}]`,
      ['elements', 0, 'external'],
      /must be true or false/,
    ],
    [
      'an unknown field of an element',
      `${HEAD}elements: [{id: e, name: E, tags: []}]`,
      ['elements', 0, 'tags'],
      /is not a known field/,
    ],
    [
      'a position of a boundary that others lie in',
      `${HEAD}elements:\n  - {id: c, name: C, parent: b}\n  - {id: b, type: boundary, name: B, position: {x: 0, y: 0}}`,
      ['elements', 1, 'position'],
      /elements\[1\]\.position must not be set/,
    ],
    [
      'a relation without source',
      `${HEAD}relations: [{id: r, to: b}]`,
      ['relations', 0, 'from'],
      /not empty/,
    ],
    [
      'a relation without target',
      `${HEAD}relations: [{id: r, from: a}]`,
      ['relations', 0, 'to'],
      /not empty/,
    ],
    [
      'an unknown field of a relation',
      `${HEAD}relations: [{id: r, from: a, to: b, label: x}]`,
      ['relations', 0, 'label'],
      /is not a known field/,
    ],
    [
      'an id used twice',
      `${HEAD}elements: [{id: e, name: E}]\nrelations: [{id: e, from: e, to: e}]`,
      ['relations', 0, 'id'],
      /already the id of elements\[0\]/,
    ],
  ])('refuses %s with its path', (_what, text, path, message) => {
    const error = refusal(text);
    expect(error.path).toEqual(path);
    expect(error.message).toMatch(message);
  });

  it('asks for an update for a newer version', () => {
    expect(() => parseC4Diagram('kind: c4-diagram\nversion: 2\nname: A')).toThrow(
      DiagramVersionError,
    );
  });
});

describe('c4DiagramKind', () => {
  const model = parseC4Diagram(
    `${HEAD}elements: [{id: e, name: E}]\nrelations: [{id: r, from: e, to: e}]`,
  );

  it('names its files', () => {
    expect(c4DiagramKind.filePatterns).toEqual(['*.c4.yaml', '*.c4.json']);
  });

  it('finds elements and their paths', () => {
    expect(c4DiagramKind.pathOf(model, 'r')).toEqual(['relations', 0]);
    expect(c4DiagramKind.pathOf(model, 'x')).toBeUndefined();
    expect(c4DiagramKind.elementAt(model, ['elements', 0, 'name'])).toBe('e');
    expect(c4DiagramKind.elementAt(model, ['name'])).toBeUndefined();
  });
});

/** Elements `a` and `b` in `g`, joined by the line `l`. */
const ANNOTATED_ELEMENTS =
  'kind: c4-diagram\nversion: 1\nname: A\nelements:\n  - id: g\n    type: boundary\n    name: Group\n  - id: a\n    name: A\n    parent: g\n  - id: b\n    name: B\n    parent: g\nrelations:\n  - id: l\n    from: a\n    to: b\n    text: goes\n';
const NOTES =
  'annotations:\n  - id: on-element\n    type: note\n    text: About A\n    to: a\n  - id: on-line\n    type: note\n    text: About the line\n    to: l\n    color: red\n  - id: both\n    type: frame\n    name: Phase 1\n    around:\n      - a\n      - b\n';

describe('parseC4Diagram and annotations', () => {
  it('reads notes and frames', () => {
    expect(parseC4Diagram(ANNOTATED_ELEMENTS + NOTES).annotations).toStrictEqual([
      { id: 'on-element', type: 'note', text: 'About A', to: 'a' },
      { id: 'on-line', type: 'note', text: 'About the line', to: 'l', color: 'red' },
      { id: 'both', type: 'frame', name: 'Phase 1', around: ['a', 'b'] },
    ]);
  });

  it('has none for an empty list', () => {
    expect(parseC4Diagram(`${ANNOTATED_ELEMENTS}annotations: []\n`)).not.toHaveProperty(
      'annotations',
    );
  });

  it.each([
    ['an id of an element', '{id: a, type: note, text: T}'],
    ['an unknown field', '{id: n, type: note, text: T, around: [a]}'],
    ['a frame around nothing', '{id: f, type: frame, around: []}'],
  ])('refuses %s', (_what, annotation) => {
    expect(() => parseC4Diagram(`${ANNOTATED_ELEMENTS}annotations:\n  - ${annotation}\n`)).toThrow(
      /annotations/,
    );
  });
});
