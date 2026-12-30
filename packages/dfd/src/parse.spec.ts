import { describe, expect, it } from 'vitest';
import { DiagramFormatError, DiagramVersionError } from '@gravionlabs/cartouche-format';
import { dataFlowDiagramKind, parseDataFlowDiagram } from '@gravionlabs/cartouche-dfd';

const HEAD = 'kind: data-flow-diagram\nversion: 1\nname: A\n';

/** The error of a text that must be refused. */
function refusal(text: string): DiagramFormatError {
  let error: unknown;
  try {
    parseDataFlowDiagram(text);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(DiagramFormatError);
  return error as DiagramFormatError;
}

describe('parseDataFlowDiagram', () => {
  it('gives a minimal document empty lists and no other fields', () => {
    expect(parseDataFlowDiagram(HEAD)).toStrictEqual({
      kind: 'data-flow-diagram',
      version: 1,
      name: 'A',
      elements: [],
      flows: [],
    });
  });

  it('reads every field', () => {
    const diagram = parseDataFlowDiagram(
      `${HEAD}description: d\ndirection: left-right\nspacing: compact\nelements:\n` +
        '  - {id: b, type: boundary, name: B, color: "#a0B1c2"}\n' +
        '  - {id: s, type: store, name: S, description: rests, color: red, position: {x: 1.4, y: -2}, parent: b}\n' +
        '  - {id: e, type: external, name: E}\n' +
        '  - {id: p, name: P}\n' +
        'flows:\n  - {id: f, from: p, to: s, text: orders, protocol: TLS}\n',
    );
    expect(diagram).toStrictEqual({
      kind: 'data-flow-diagram',
      version: 1,
      name: 'A',
      description: 'd',
      direction: 'left-right',
      spacing: 'compact',
      elements: [
        { id: 'b', type: 'boundary', name: 'B', color: '#a0B1c2' },
        {
          id: 's',
          type: 'store',
          name: 'S',
          description: 'rests',
          color: 'red',
          position: { x: 1, y: -2 },
          parent: 'b',
        },
        { id: 'e', type: 'external', name: 'E' },
        { id: 'p', type: 'process', name: 'P' },
      ],
      flows: [{ id: 'f', from: 'p', to: 's', text: 'orders', protocol: 'TLS' }],
    });
  });

  it('takes the default type and empty texts as not set', () => {
    const diagram = parseDataFlowDiagram(
      `${HEAD}description: ''\nelements:\n  - {id: p, type: process, name: P, description: '', parent: ''}\n` +
        "flows:\n  - {id: f, from: p, to: p, text: '', protocol: ''}\n",
    );
    expect(diagram).toStrictEqual({
      kind: 'data-flow-diagram',
      version: 1,
      name: 'A',
      elements: [{ id: 'p', type: 'process', name: 'P' }],
      flows: [{ id: 'f', from: 'p', to: 'p' }],
    });
  });

  it('keeps the position of an empty boundary and of a process that others name as parent', () => {
    const diagram = parseDataFlowDiagram(
      `${HEAD}elements:\n  - {id: b, type: boundary, name: B, position: {x: 1, y: 2}}\n` +
        '  - {id: p, name: P, position: {x: 3, y: 4}}\n  - {id: q, name: Q, parent: p}\n',
    );
    expect(diagram.elements.map((element) => element.position)).toEqual([
      { x: 1, y: 2 },
      { x: 3, y: 4 },
      undefined,
    ]);
  });

  it('opens what names nothing or what does not fit', () => {
    const diagram = parseDataFlowDiagram(
      `${HEAD}elements:\n  - {id: a, type: boundary, name: A, parent: b}\n` +
        '  - {id: b, type: boundary, name: B, parent: a}\n  - {id: c, name: C, parent: nowhere}\n' +
        'flows:\n  - {id: f, from: gone, to: missing}\n',
    );
    expect(diagram.elements.map((element) => element.parent)).toEqual(['b', 'a', 'nowhere']);
    expect(diagram.flows).toEqual([{ id: 'f', from: 'gone', to: 'missing' }]);
  });

  it.each<[string, string, (string | number)[], RegExp]>([
    ['another kind', 'kind: other\nversion: 1\nname: A', ['kind'], /must be "data-flow-diagram"/],
    ['no name', 'kind: data-flow-diagram\nversion: 1', ['name'], /name must be a text/],
    ['an unknown field', `${HEAD}threats: []`, ['threats'], /threats is not a known field/],
    ['a list that is none', `${HEAD}elements: {}`, ['elements'], /elements must be a list/],
    ['an element without id', `${HEAD}elements: [{name: P}]`, ['elements', 0, 'id'], /not empty/],
    ['an element without name', `${HEAD}elements: [{id: p}]`, ['elements', 0, 'name'], /not empty/],
    [
      'an unknown type',
      `${HEAD}elements: [{id: p, name: P, type: person}]`,
      ['elements', 0, 'type'],
      /must be one of external, process, store, boundary/,
    ],
    [
      'an unknown field of an element',
      `${HEAD}elements: [{id: p, name: P, technology: x}]`,
      ['elements', 0, 'technology'],
      /elements\[0\]\.technology is not a known field/,
    ],
    [
      'an unknown color',
      `${HEAD}elements: [{id: p, name: P, color: black}]`,
      ['elements', 0, 'color'],
      /must be one of red, /,
    ],
    [
      'half a position',
      `${HEAD}elements: [{id: p, name: P, position: {x: 1}}]`,
      ['elements', 0, 'position', 'y'],
      /must be a number/,
    ],
    [
      'a position of a boundary that others lie in',
      `${HEAD}elements:\n  - {id: p, name: P, parent: b}\n  - {id: b, type: boundary, name: B, position: {x: 0, y: 0}}`,
      ['elements', 1, 'position'],
      /elements\[1\]\.position must not be set/,
    ],
    ['a flow without source', `${HEAD}flows: [{id: f, to: b}]`, ['flows', 0, 'from'], /not empty/],
    ['a flow without target', `${HEAD}flows: [{id: f, from: a}]`, ['flows', 0, 'to'], /not empty/],
    [
      'an unknown field of a flow',
      `${HEAD}flows: [{id: f, from: a, to: b, encrypted: true}]`,
      ['flows', 0, 'encrypted'],
      /flows\[0\]\.encrypted is not a known field/,
    ],
    [
      'an id used twice',
      `${HEAD}elements: [{id: p, name: P}]\nflows: [{id: p, from: p, to: p}]`,
      ['flows', 0, 'id'],
      /already the id of elements\[0\]/,
    ],
  ])('refuses %s with its path', (_what, text, path, message) => {
    const error = refusal(text);
    expect(error.path).toEqual(path);
    expect(error.message).toMatch(message);
  });

  it('asks for an update for a newer version', () => {
    expect(() => parseDataFlowDiagram('kind: data-flow-diagram\nversion: 2\nname: A')).toThrow(
      DiagramVersionError,
    );
  });
});

describe('dataFlowDiagramKind', () => {
  const { model } = dataFlowDiagramKind.parse(
    `${HEAD}elements: [{id: p, name: P}]\nflows: [{id: f, from: p, to: p}]`,
  );

  it('names its files', () => {
    expect(dataFlowDiagramKind.filePatterns).toEqual(['*.dfd.yaml', '*.dfd.json']);
  });

  it('finds elements and flows and their paths', () => {
    expect(dataFlowDiagramKind.pathOf(model, 'p')).toEqual(['elements', 0]);
    expect(dataFlowDiagramKind.pathOf(model, 'f')).toEqual(['flows', 0]);
    expect(dataFlowDiagramKind.pathOf(model, 'x')).toBeUndefined();
    expect(dataFlowDiagramKind.elementAt(model, ['flows', 0, 'from'])).toBe('f');
    expect(dataFlowDiagramKind.elementAt(model, ['elements', 1])).toBeUndefined();
    expect(dataFlowDiagramKind.elementAt(model, ['name'])).toBeUndefined();
  });
});

/** Elements `a` and `b` in `g`, joined by the line `l`. */
const ANNOTATED_ELEMENTS =
  'kind: data-flow-diagram\nversion: 1\nname: A\nelements:\n  - id: g\n    type: boundary\n    name: Group\n  - id: a\n    name: A\n    parent: g\n  - id: b\n    name: B\n    parent: g\nflows:\n  - id: l\n    from: a\n    to: b\n    text: goes\n';
const NOTES =
  'annotations:\n  - id: on-element\n    type: note\n    text: About A\n    to: a\n  - id: on-line\n    type: note\n    text: About the line\n    to: l\n    color: red\n  - id: both\n    type: frame\n    name: Phase 1\n    around:\n      - a\n      - b\n';

describe('parseDataFlowDiagram and annotations', () => {
  it('reads notes and frames', () => {
    expect(parseDataFlowDiagram(ANNOTATED_ELEMENTS + NOTES).annotations).toStrictEqual([
      { id: 'on-element', type: 'note', text: 'About A', to: 'a' },
      { id: 'on-line', type: 'note', text: 'About the line', to: 'l', color: 'red' },
      { id: 'both', type: 'frame', name: 'Phase 1', around: ['a', 'b'] },
    ]);
  });

  it('has none for an empty list', () => {
    expect(parseDataFlowDiagram(`${ANNOTATED_ELEMENTS}annotations: []\n`)).not.toHaveProperty(
      'annotations',
    );
  });

  it.each([
    ['an id of an element', '{id: a, type: note, text: T}'],
    ['an unknown field', '{id: n, type: note, text: T, around: [a]}'],
    ['a frame around nothing', '{id: f, type: frame, around: []}'],
  ])('refuses %s', (_what, annotation) => {
    expect(() =>
      parseDataFlowDiagram(`${ANNOTATED_ELEMENTS}annotations:\n  - ${annotation}\n`),
    ).toThrow(/annotations/);
  });
});
