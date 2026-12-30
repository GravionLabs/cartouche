import { flowchartKind, parseFlowchart, validateFlowchart } from '@gravionlabs/cartouche-flowchart';
import { describe, expect, it } from 'vitest';
import { order } from './testing-diagrams-order';

const read = (body: string) => parseFlowchart(`kind: flowchart\nversion: 1\nname: A\n${body}`);

/** Code, severity, element and path of each finding. */
const found = (body: string) =>
  validateFlowchart(read(body)).map((f) => [f.code, f.severity, f.elementId, f.path.join('.')]);

describe('findings of a flowchart', () => {
  it('has none for a correct one', () => {
    expect(validateFlowchart(order)).toEqual([]);
  });

  it('reports unknown ends of lines and unknown parents as errors', () => {
    expect(
      found(`nodes:
  - { id: a, text: A, parent: nowhere }
lines:
  - { id: l, from: x, to: y }
`),
    ).toEqual([
      ['unknown-node', 'error', 'l', 'lines.0.from'],
      ['unknown-node', 'error', 'l', 'lines.0.to'],
      ['unknown-parent', 'error', 'a', 'nodes.0.parent'],
    ]);
  });

  it('reports a parent that is no group', () => {
    const mistaken = read('nodes:\n  - { id: a, text: A }\n  - { id: b, text: B, parent: a }\n');
    expect(flowchartKind.validate(mistaken)).toMatchObject([
      { code: 'parent-not-group', severity: 'error', elementId: 'b', path: ['nodes', 1, 'parent'] },
    ]);
  });

  it('reports a circle of parents once, also of one node', () => {
    const body = `nodes:
  - { id: a, type: group, text: A, parent: b }
  - { id: b, type: group, text: B, parent: a }
  - { id: c, type: group, text: C, parent: c }
`;
    expect(found(body)).toEqual([
      ['parent-cycle', 'error', 'a', 'nodes.0.parent'],
      ['parent-cycle', 'error', 'c', 'nodes.2.parent'],
    ]);
    expect(validateFlowchart(read(body))[0]!.message).toBe(
      'Nodes lie in each other in a circle: A → B → A',
    );
  });

  it('reports a line between a group and something inside it, in both directions and deep', () => {
    expect(
      found(`nodes:
  - { id: outer, type: group, text: Outer }
  - { id: inner, type: group, text: Inner, parent: outer }
  - { id: a, text: A, parent: inner }
  - { id: b, text: B, parent: outer }
lines:
  - { id: in, from: outer, to: a }
  - { id: out, from: inner, to: outer }
  - { id: sibling, from: inner, to: b }
  - { id: self, from: outer, to: outer }
`),
    ).toEqual([
      ['line-into-own-group', 'error', 'in', 'lines.0'],
      ['line-into-own-group', 'error', 'out', 'lines.1'],
    ]);
  });

  it('warns of a text of white space only and of an empty group', () => {
    expect(
      found('nodes:\n  - { id: a, text: " \\n " }\n  - { id: g, type: group, text: G }\n'),
    ).toEqual([
      ['node-without-text', 'warning', 'a', 'nodes.0.text'],
      ['empty-group', 'warning', 'g', 'nodes.1'],
    ]);
  });

  it.each([
    ['the same ends', '{ from: a, to: b }', '{ from: a, to: b, style: thick }', true],
    ['the same text', '{ from: a, to: b, text: x }', '{ from: a, to: b, text: x }', true],
    ['other texts', '{ from: a, to: b, text: x }', '{ from: a, to: b, text: y }', false],
    ['the way back', '{ from: a, to: b }', '{ from: b, to: a }', false],
    ['no arrows', '{ from: a, to: b, arrow: none }', '{ from: b, to: a, arrow: none }', true],
    ['two arrows each', '{ from: a, to: b, arrow: both }', '{ from: b, to: a, arrow: both }', true],
    ['other arrows', '{ from: a, to: b }', '{ from: b, to: a, arrow: both }', false],
    ['other arrows back', '{ from: a, to: b, arrow: both }', '{ from: b, to: a }', false],
  ])('tells whether a line is drawn twice: %s', (_, first, second, twice) => {
    const lines = [first, second].map((line, i) => line.replace('{', `{ id: l${i},`));
    expect(
      found(`nodes:
  - { id: a, text: A }
  - { id: b, text: B }
lines:
  - ${lines[0]}
  - ${lines[1]}
`),
    ).toEqual(twice ? [['duplicate-line', 'warning', 'l1', 'lines.1']] : []);
  });

  it.each([
    ['no line', [], true],
    ['one way out', ['{ from: d, to: a }'], true],
    ['one way out and one in', ['{ from: d, to: a }', '{ from: b, to: d }'], true],
    ['two ways out', ['{ from: d, to: a }', '{ from: d, to: b }'], false],
    ['one that points both ways', ['{ from: d, to: a }', '{ from: b, to: d, arrow: both }'], false],
  ])('warns of a decision with fewer than two ways out: %s', (_, lines, warns) => {
    const list = lines.map((line, i) => `  - ${line.replace('{', `{ id: l${i},`)}\n`).join('');
    expect(
      found(`nodes:
  - { id: d, shape: decision, text: D }
  - { id: a, text: A }
  - { id: b, text: B }
lines:${list ? `\n${list}` : ' []\n'}`),
    ).toEqual(warns ? [['decision-without-choice', 'warning', 'd', 'nodes.0']] : []);
  });
});

/** Elements `a` and `b` in `g`, joined by the line `l`. */
const ANNOTATED_ELEMENTS =
  'kind: flowchart\nversion: 1\nname: A\nnodes:\n  - id: g\n    type: group\n    text: Group\n  - id: a\n    text: A\n    parent: g\n  - id: b\n    text: B\n    parent: g\nlines:\n  - id: l\n    from: a\n    to: b\n    text: goes\n';
const NOTES =
  'annotations:\n  - id: on-element\n    type: note\n    text: About A\n    to: a\n  - id: on-line\n    type: note\n    text: About the line\n    to: l\n    color: red\n  - id: both\n    type: frame\n    name: Phase 1\n    around:\n      - a\n      - b\n';

describe('validateFlowchart and annotations', () => {
  it('accepts notes and frames of elements and lines', () => {
    const codes = validateFlowchart(parseFlowchart(ANNOTATED_ELEMENTS + NOTES)).map(
      ({ code }) => code,
    );

    expect(codes.filter((code) => code.includes('note') || code.includes('frame'))).toEqual([]);
  });

  it('reports unknown and repeated targets', () => {
    const model = parseFlowchart(
      `${ANNOTATED_ELEMENTS}annotations:\n` +
        '  - {id: n, type: note, text: T, to: gone}\n' +
        '  - {id: f, type: frame, around: [a, a, n]}\n',
    );

    expect(
      validateFlowchart(model)
        .filter((finding) => finding.path[0] === 'annotations')
        .map(({ code, severity, elementId, path }) => [code, severity, elementId, path]),
    ).toEqual([
      ['unknown-note-target', 'error', 'n', ['annotations', 0, 'to']],
      ['repeated-frame-element', 'warning', 'f', ['annotations', 1, 'around', 1]],
      ['unknown-frame-element', 'error', 'f', ['annotations', 1, 'around', 2]],
    ]);
  });
});
