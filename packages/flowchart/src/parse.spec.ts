import { describe, expect, it } from 'vitest';
import { DiagramFormatError, DiagramVersionError } from '@gravionlabs/cartouche-format';
import { flowchartKind, parseFlowchart } from '@gravionlabs/cartouche-flowchart';

const HEAD = 'kind: flowchart\nversion: 1\nname: A\n';

/** The error of a text that must be refused. */
function refusal(text: string): DiagramFormatError {
  let error: unknown;
  try {
    parseFlowchart(text);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(DiagramFormatError);
  return error as DiagramFormatError;
}

describe('parseFlowchart', () => {
  it('gives a minimal document empty lists and no other fields', () => {
    expect(parseFlowchart(HEAD)).toStrictEqual({
      kind: 'flowchart',
      version: 1,
      name: 'A',
      nodes: [],
      lines: [],
    });
  });

  it('reads every field', () => {
    const flowchart = parseFlowchart(
      `${HEAD}description: d\ndirection: left-right\nspacing: compact\nnodes:\n` +
        '  - {id: g, type: group, text: G, color: "#a0B1c2"}\n' +
        '  - {id: d, shape: decision, text: D, color: red, position: {x: 1.4, y: -2}, parent: g}\n' +
        '  - {id: p, text: P}\n' +
        'lines:\n  - {id: l, from: d, to: g, text: yes it is, style: dotted, arrow: both}\n',
    );
    expect(flowchart).toStrictEqual({
      kind: 'flowchart',
      version: 1,
      name: 'A',
      description: 'd',
      direction: 'left-right',
      spacing: 'compact',
      nodes: [
        { id: 'g', type: 'group', text: 'G', color: '#a0B1c2' },
        {
          id: 'd',
          type: 'node',
          shape: 'decision',
          text: 'D',
          color: 'red',
          position: { x: 1, y: -2 },
          parent: 'g',
        },
        { id: 'p', type: 'node', text: 'P' },
      ],
      lines: [{ id: 'l', from: 'd', to: 'g', text: 'yes it is', style: 'dotted', arrow: 'both' }],
    });
  });

  it('takes the defaults and empty texts as not set', () => {
    const flowchart = parseFlowchart(
      `${HEAD}description: ''\nnodes:\n  - {id: n, type: node, shape: process, text: N, parent: ''}\n` +
        "lines:\n  - {id: l, from: n, to: n, text: ''}\n",
    );
    expect(flowchart).toStrictEqual({
      kind: 'flowchart',
      version: 1,
      name: 'A',
      nodes: [{ id: 'n', type: 'node', text: 'N' }],
      lines: [{ id: 'l', from: 'n', to: 'n' }],
    });
  });

  it('keeps the position of an empty group and of a node that others name as parent', () => {
    const flowchart = parseFlowchart(
      `${HEAD}nodes:\n  - {id: g, type: group, text: G, position: {x: 1, y: 2}}\n` +
        '  - {id: n, text: N, position: {x: 3, y: 4}}\n  - {id: m, text: M, parent: n}\n',
    );
    expect(flowchart.nodes.map((node) => node.position)).toEqual([
      { x: 1, y: 2 },
      { x: 3, y: 4 },
      undefined,
    ]);
  });

  it('opens what names nothing or what does not fit', () => {
    const flowchart = parseFlowchart(
      `${HEAD}nodes:\n  - {id: a, type: group, text: A, parent: b}\n  - {id: b, type: group, text: B, parent: a}\n` +
        '  - {id: c, text: C, parent: nowhere}\nlines:\n  - {id: l, from: gone, to: missing}\n',
    );
    expect(flowchart.nodes.map((node) => node.parent)).toEqual(['b', 'a', 'nowhere']);
    expect(flowchart.lines).toEqual([{ id: 'l', from: 'gone', to: 'missing' }]);
  });

  it.each<[string, string, (string | number)[], RegExp]>([
    ['another kind', 'kind: other\nversion: 1\nname: A', ['kind'], /must be "flowchart"/],
    ['no name', 'kind: flowchart\nversion: 1', ['name'], /name must be a text/],
    ['an unknown field', `${HEAD}lanes: []`, ['lanes'], /lanes is not a known field/],
    ['a list that is none', `${HEAD}nodes: {}`, ['nodes'], /nodes must be a list/],
    ['a node without id', `${HEAD}nodes: [{text: N}]`, ['nodes', 0, 'id'], /not empty/],
    ['a node without text', `${HEAD}nodes: [{id: n}]`, ['nodes', 0, 'text'], /not empty/],
    [
      'an unknown type',
      `${HEAD}nodes: [{id: n, text: N, type: lane}]`,
      ['nodes', 0, 'type'],
      /must be one of node, group/,
    ],
    [
      'an unknown shape',
      `${HEAD}nodes: [{id: n, text: N, shape: hexagon}]`,
      ['nodes', 0, 'shape'],
      /must be one of process, decision, terminator, input-output, database, subprocess, circle/,
    ],
    [
      'the default shape of a group',
      `${HEAD}nodes: [{id: g, text: G, type: group, shape: process}]`,
      ['nodes', 0, 'shape'],
      /a group has none/,
    ],
    [
      'an unknown field of a node',
      `${HEAD}nodes: [{id: n, text: N, link: x}]`,
      ['nodes', 0, 'link'],
      /is not a known field/,
    ],
    [
      'a position of a group that others lie in',
      `${HEAD}nodes:\n  - {id: n, text: N, parent: g}\n  - {id: g, type: group, text: G, position: {x: 0, y: 0}}`,
      ['nodes', 1, 'position'],
      /nodes\[1\]\.position must not be set/,
    ],
    ['a line without source', `${HEAD}lines: [{id: l, to: b}]`, ['lines', 0, 'from'], /not empty/],
    ['a line without target', `${HEAD}lines: [{id: l, from: a}]`, ['lines', 0, 'to'], /not empty/],
    [
      'an unknown style',
      `${HEAD}lines: [{id: l, from: a, to: b, style: dashed}]`,
      ['lines', 0, 'style'],
      /must be one of dotted, thick/,
    ],
    [
      'an unknown arrow',
      `${HEAD}lines: [{id: l, from: a, to: b, arrow: start}]`,
      ['lines', 0, 'arrow'],
      /must be one of both, none/,
    ],
    [
      'an unknown field of a line',
      `${HEAD}lines: [{id: l, from: a, to: b, label: x}]`,
      ['lines', 0, 'label'],
      /is not a known field/,
    ],
    [
      'an id used twice',
      `${HEAD}nodes: [{id: n, text: N}]\nlines: [{id: n, from: n, to: n}]`,
      ['lines', 0, 'id'],
      /already the id of nodes\[0\]/,
    ],
  ])('refuses %s with its path', (_what, text, path, message) => {
    const error = refusal(text);
    expect(error.path).toEqual(path);
    expect(error.message).toMatch(message);
  });

  it('asks for an update for a newer version', () => {
    expect(() => parseFlowchart('kind: flowchart\nversion: 2\nname: A')).toThrow(
      DiagramVersionError,
    );
  });
});

describe('flowchartKind', () => {
  const { model } = flowchartKind.parse(
    `${HEAD}nodes: [{id: n, text: N}]\nlines: [{id: l, from: n, to: n}]`,
  );

  it('names its files', () => {
    expect(flowchartKind.filePatterns).toEqual(['*.flow.yaml', '*.flow.json']);
  });

  it('finds nodes and lines and their paths', () => {
    expect(flowchartKind.pathOf(model, 'n')).toEqual(['nodes', 0]);
    expect(flowchartKind.pathOf(model, 'l')).toEqual(['lines', 0]);
    expect(flowchartKind.pathOf(model, 'x')).toBeUndefined();
    expect(flowchartKind.elementAt(model, ['lines', 0, 'from'])).toBe('l');
    expect(flowchartKind.elementAt(model, ['nodes', 1])).toBeUndefined();
    expect(flowchartKind.elementAt(model, ['name'])).toBeUndefined();
  });
});

/** Elements `a` and `b` in `g`, joined by the line `l`. */
const ANNOTATED_ELEMENTS =
  'kind: flowchart\nversion: 1\nname: A\nnodes:\n  - id: g\n    type: group\n    text: Group\n  - id: a\n    text: A\n    parent: g\n  - id: b\n    text: B\n    parent: g\nlines:\n  - id: l\n    from: a\n    to: b\n    text: goes\n';
const NOTES =
  'annotations:\n  - id: on-element\n    type: note\n    text: About A\n    to: a\n  - id: on-line\n    type: note\n    text: About the line\n    to: l\n    color: red\n  - id: both\n    type: frame\n    name: Phase 1\n    around:\n      - a\n      - b\n';

describe('parseFlowchart and annotations', () => {
  it('reads notes and frames', () => {
    expect(parseFlowchart(ANNOTATED_ELEMENTS + NOTES).annotations).toStrictEqual([
      { id: 'on-element', type: 'note', text: 'About A', to: 'a' },
      { id: 'on-line', type: 'note', text: 'About the line', to: 'l', color: 'red' },
      { id: 'both', type: 'frame', name: 'Phase 1', around: ['a', 'b'] },
    ]);
  });

  it('has none for an empty list', () => {
    expect(parseFlowchart(`${ANNOTATED_ELEMENTS}annotations: []\n`)).not.toHaveProperty(
      'annotations',
    );
  });

  it.each([
    ['an id of an element', '{id: a, type: note, text: T}'],
    ['an unknown field', '{id: n, type: note, text: T, around: [a]}'],
    ['a frame around nothing', '{id: f, type: frame, around: []}'],
  ])('refuses %s', (_what, annotation) => {
    expect(() => parseFlowchart(`${ANNOTATED_ELEMENTS}annotations:\n  - ${annotation}\n`)).toThrow(
      /annotations/,
    );
  });
});
