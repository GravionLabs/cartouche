import { describe, expect, it } from 'vitest';
import {
  DiagramFormatError,
  DiagramVersionError,
  createKindRegistry,
  openDocument,
} from '@gravionlabs/cartouche-format';
import {
  activityDiagramKind,
  classDiagramKind,
  parseActivityDiagram,
} from '@gravionlabs/cartouche-uml';

const HEAD = 'kind: activity-diagram\nversion: 1\nname: A\n';

/** The error of a text that must be refused. */
function refusal(text: string): DiagramFormatError {
  let error: unknown;
  try {
    parseActivityDiagram(text);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(DiagramFormatError);
  return error as DiagramFormatError;
}

describe('parseActivityDiagram', () => {
  it('gives a minimal document empty lists and no other fields', () => {
    expect(parseActivityDiagram(HEAD)).toStrictEqual({
      kind: 'activity-diagram',
      version: 1,
      name: 'A',
      nodes: [],
      flows: [],
    });
  });

  it('reads every field', () => {
    const diagram = parseActivityDiagram(
      `${HEAD}description: d\ndirection: left-right\nspacing: compact\nnodes:\n` +
        '  - {id: a, type: action, name: N, description: x, color: red, position: {x: 1.4, y: -2}}\n' +
        'flows:\n  - {id: f, from: a, to: a, guard: g}\n',
    );
    expect(diagram).toStrictEqual({
      kind: 'activity-diagram',
      version: 1,
      name: 'A',
      description: 'd',
      direction: 'left-right',
      spacing: 'compact',
      nodes: [
        {
          id: 'a',
          type: 'action',
          name: 'N',
          description: 'x',
          color: 'red',
          position: { x: 1, y: -2 },
        },
      ],
      flows: [{ id: 'f', from: 'a', to: 'a', guard: 'g' }],
    });
  });

  it('needs a name for an action only; a decision may have one', () => {
    const diagram = parseActivityDiagram(
      `${HEAD}nodes:\n  - {id: i, type: initial}\n  - {id: d, type: decision, name: Paid?}\n` +
        "  - {id: m, type: decision, name: ''}\n  - {id: b, type: fork}\n  - {id: e, type: final}\n",
    );
    expect(diagram.nodes).toStrictEqual([
      { id: 'i', type: 'initial' },
      { id: 'd', type: 'decision', name: 'Paid?' },
      { id: 'm', type: 'decision' },
      { id: 'b', type: 'fork' },
      { id: 'e', type: 'final' },
    ]);
  });

  it('opens dangling references', () => {
    const diagram = parseActivityDiagram(`${HEAD}flows: [{id: f, from: gone, to: nowhere}]`);
    expect(diagram.flows).toStrictEqual([{ id: 'f', from: 'gone', to: 'nowhere' }]);
  });

  it.each<[string, string, (string | number)[], RegExp]>([
    ['another kind', 'kind: other\nversion: 1\nname: A', ['kind'], /"activity-diagram"/],
    ['no name', 'kind: activity-diagram\nversion: 1', ['name'], /name must be a text/],
    ['an unknown field', `${HEAD}lanes: []`, ['lanes'], /lanes is not a known field/],
    ['a list that is none', `${HEAD}nodes: {}`, ['nodes'], /nodes must be a list/],
    ['a node without id', `${HEAD}nodes: [{name: N}]`, ['nodes', 0, 'id'], /not empty/],
    ['an action without name', `${HEAD}nodes: [{id: a}]`, ['nodes', 0, 'name'], /not empty/],
    [
      'an action with an empty name',
      `${HEAD}nodes: [{id: a, type: action, name: ''}]`,
      ['nodes', 0, 'name'],
      /not empty/,
    ],
    ...['initial', 'final', 'fork'].flatMap((type) =>
      ['N', "''"].map((name): [string, string, (string | number)[], RegExp] => [
        `a name ${name} of a node of the type ${type}`,
        `${HEAD}nodes: [{id: a, type: ${type}, name: ${name}}]`,
        ['nodes', 0, 'name'],
        /nodes\[0\]\.name must not be set/,
      ]),
    ),
    [
      'a join as its own type',
      `${HEAD}nodes: [{id: a, type: join}]`,
      ['nodes', 0, 'type'],
      /nodes\[0\]\.type must be one of action, initial, final, decision, fork/,
    ],
    [
      'an unknown field of a node',
      `${HEAD}nodes: [{id: a, name: N, parent: b}]`,
      ['nodes', 0, 'parent'],
      /is not a known field/,
    ],
    [
      'half a position',
      `${HEAD}nodes: [{id: a, name: N, position: {x: 1}}]`,
      ['nodes', 0, 'position', 'y'],
      /must be a number/,
    ],
    [
      'a wrong color',
      `${HEAD}nodes: [{id: a, name: N, color: black}]`,
      ['nodes', 0, 'color'],
      /#rrggbb/,
    ],
    ['a flow without target', `${HEAD}flows: [{id: f, from: a}]`, ['flows', 0, 'to'], /not empty/],
    [
      'a guard that is no text',
      `${HEAD}flows: [{id: f, from: a, to: b, guard: [x]}]`,
      ['flows', 0, 'guard'],
      /must be text/,
    ],
    [
      'an unknown field of a flow',
      `${HEAD}flows: [{id: f, from: a, to: b, trigger: x}]`,
      ['flows', 0, 'trigger'],
      /is not a known field/,
    ],
    [
      'an id used twice',
      `${HEAD}nodes: [{id: a, name: N}]\nflows: [{id: a, from: a, to: a}]`,
      ['flows', 0, 'id'],
      /already the id of nodes\[0\]/,
    ],
  ])('refuses %s with its path', (_what, text, path, message) => {
    const error = refusal(text);
    expect(error.path).toEqual(path);
    expect(error.message).toMatch(message);
  });

  it('asks for an update for a newer version', () => {
    expect(() => parseActivityDiagram('kind: activity-diagram\nversion: 2\nname: A')).toThrow(
      DiagramVersionError,
    );
  });
});

describe('activityDiagramKind', () => {
  const model = parseActivityDiagram(
    `${HEAD}nodes: [{id: a, name: N}]\nflows: [{id: f, from: a, to: a}]`,
  );

  it('finds elements and their paths', () => {
    expect(activityDiagramKind.pathOf(model, 'f')).toEqual(['flows', 0]);
    expect(activityDiagramKind.pathOf(model, 'x')).toBeUndefined();
    expect(activityDiagramKind.elementAt(model, ['nodes', 0, 'name'])).toBe('a');
    expect(activityDiagramKind.elementAt(model, ['name'])).toBeUndefined();
  });

  it('is not yet a kind that a program opens', () => {
    expect(() => openDocument(HEAD, createKindRegistry([classDiagramKind]))).toThrow(
      /Unknown kind "activity-diagram"/,
    );
  });
});
