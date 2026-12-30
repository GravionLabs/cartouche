import { describe, expect, it } from 'vitest';
import {
  DiagramFormatError,
  DiagramVersionError,
  createKindRegistry,
  openDocument,
} from '@gravionlabs/cartouche-format';
import { classDiagramKind, parseStateDiagram, stateDiagramKind } from '@gravionlabs/cartouche-uml';

const HEAD = 'kind: state-diagram\nversion: 1\nname: A\n';

/** The error of a text that must be refused. */
function refusal(text: string): DiagramFormatError {
  let error: unknown;
  try {
    parseStateDiagram(text);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(DiagramFormatError);
  return error as DiagramFormatError;
}

describe('parseStateDiagram', () => {
  it('gives a minimal document empty lists and no other fields', () => {
    expect(parseStateDiagram(HEAD)).toStrictEqual({
      kind: 'state-diagram',
      version: 1,
      name: 'A',
      states: [],
      transitions: [],
    });
  });

  it('reads every field', () => {
    const diagram = parseStateDiagram(
      `${HEAD}description: d\ndirection: left-right\nspacing: compact\nstates:\n` +
        '  - {id: o, name: Outer}\n' +
        '  - {id: s, type: state, name: S, description: x, color: red, position: {x: 1.4, y: -2}, parent: o, entry: a, do: b, exit: c}\n' +
        'transitions:\n  - {id: t, from: s, to: o, trigger: e, guard: g, action: f}\n',
    );
    expect(diagram).toStrictEqual({
      kind: 'state-diagram',
      version: 1,
      name: 'A',
      description: 'd',
      direction: 'left-right',
      spacing: 'compact',
      states: [
        { id: 'o', type: 'state', name: 'Outer' },
        {
          id: 's',
          type: 'state',
          name: 'S',
          description: 'x',
          color: 'red',
          position: { x: 1, y: -2 },
          parent: 'o',
          entry: 'a',
          do: 'b',
          exit: 'c',
        },
      ],
      transitions: [{ id: 't', from: 's', to: 'o', trigger: 'e', guard: 'g', action: 'f' }],
    });
  });

  it('needs no name for an initial or final state', () => {
    const diagram = parseStateDiagram(
      `${HEAD}states:\n  - {id: i, type: initial, name: ''}\n  - {id: f, type: final, name: Done}\n`,
    );
    expect(diagram.states).toStrictEqual([
      { id: 'i', type: 'initial' },
      { id: 'f', type: 'final', name: 'Done' },
    ]);
  });

  it('opens dangling references and states that lie in each other', () => {
    const diagram = parseStateDiagram(
      `${HEAD}states:\n  - {id: a, name: A, parent: b}\n  - {id: b, name: B, parent: a}\n` +
        '  - {id: c, name: C, parent: nowhere}\ntransitions:\n  - {id: t, from: a, to: gone}\n',
    );
    expect(diagram.states).toHaveLength(3);
    expect(diagram.transitions[0]!.to).toBe('gone');
  });

  it.each<[string, string, (string | number)[], RegExp]>([
    ['another kind', 'kind: other\nversion: 1\nname: A', ['kind'], /must be "state-diagram"/],
    ['no name', 'kind: state-diagram\nversion: 1', ['name'], /name must be a text/],
    ['an unknown field', `${HEAD}regions: []`, ['regions'], /regions is not a known field/],
    ['a list that is none', `${HEAD}states: {}`, ['states'], /states must be a list/],
    ['a state without id', `${HEAD}states: [{name: S}]`, ['states', 0, 'id'], /not empty/],
    ['a state without name', `${HEAD}states: [{id: s}]`, ['states', 0, 'name'], /not empty/],
    [
      'a type that is none',
      `${HEAD}states: [{id: s, type: junction}]`,
      ['states', 0, 'type'],
      /states\[0\]\.type must be one of state, initial, final/,
    ],
    [
      'an unknown field of a state',
      `${HEAD}states: [{id: s, name: S, size: {width: 1, height: 1}}]`,
      ['states', 0, 'size'],
      /is not a known field/,
    ],
    [
      'a position of a state that others lie in',
      `${HEAD}states:\n  - {id: c, name: C, parent: p}\n  - {id: p, name: P, position: {x: 0, y: 0}}`,
      ['states', 1, 'position'],
      /states\[1\]\.position must not be set/,
    ],
    [
      'half a position',
      `${HEAD}states: [{id: s, name: S, position: {x: 1}}]`,
      ['states', 0, 'position', 'y'],
      /must be a number/,
    ],
    [
      'a wrong color',
      `${HEAD}states: [{id: s, name: S, color: black}]`,
      ['states', 0, 'color'],
      /#rrggbb/,
    ],
    [
      'an activity that is no text',
      `${HEAD}states: [{id: s, name: S, do: [a]}]`,
      ['states', 0, 'do'],
      /must be text/,
    ],
    [
      'a transition without target',
      `${HEAD}transitions: [{id: t, from: a}]`,
      ['transitions', 0, 'to'],
      /not empty/,
    ],
    [
      'an unknown field of a transition',
      `${HEAD}transitions: [{id: t, from: a, to: b, label: x}]`,
      ['transitions', 0, 'label'],
      /is not a known field/,
    ],
    [
      'an id used twice',
      `${HEAD}states: [{id: s, name: S}]\ntransitions: [{id: s, from: s, to: s}]`,
      ['transitions', 0, 'id'],
      /already the id of states\[0\]/,
    ],
  ])('refuses %s with its path', (_what, text, path, message) => {
    const error = refusal(text);
    expect(error.path).toEqual(path);
    expect(error.message).toMatch(message);
  });

  it('asks for an update for a newer version', () => {
    expect(() => parseStateDiagram('kind: state-diagram\nversion: 2\nname: A')).toThrow(
      DiagramVersionError,
    );
  });
});

describe('stateDiagramKind', () => {
  const model = parseStateDiagram(
    `${HEAD}states: [{id: s, name: S}]\ntransitions: [{id: t, from: s, to: s}]`,
  );

  it('finds elements and their paths', () => {
    expect(stateDiagramKind.pathOf(model, 't')).toEqual(['transitions', 0]);
    expect(stateDiagramKind.pathOf(model, 'x')).toBeUndefined();
    expect(stateDiagramKind.elementAt(model, ['states', 0, 'name'])).toBe('s');
    expect(stateDiagramKind.elementAt(model, ['name'])).toBeUndefined();
  });

  it('is not yet a kind that a program opens', () => {
    expect(() => openDocument(HEAD, createKindRegistry([classDiagramKind]))).toThrow(
      /Unknown kind "state-diagram"/,
    );
  });
});
