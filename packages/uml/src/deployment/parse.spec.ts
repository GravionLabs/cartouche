import { describe, expect, it } from 'vitest';
import {
  DiagramFormatError,
  DiagramVersionError,
  createKindRegistry,
  openDocument,
} from '@gravionlabs/cartouche-format';
import {
  classDiagramKind,
  deploymentDiagramKind,
  parseDeploymentDiagram,
} from '@gravionlabs/cartouche-uml';

const HEAD = 'kind: deployment-diagram\nversion: 1\nname: A\n';

/** The error of a text that must be refused. */
function refusal(text: string): DiagramFormatError {
  let error: unknown;
  try {
    parseDeploymentDiagram(text);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(DiagramFormatError);
  return error as DiagramFormatError;
}

describe('parseDeploymentDiagram', () => {
  it('gives a minimal document empty lists and no other fields', () => {
    expect(parseDeploymentDiagram(HEAD)).toStrictEqual({
      kind: 'deployment-diagram',
      version: 1,
      name: 'A',
      elements: [],
      relations: [],
    });
  });

  it('reads every field', () => {
    const diagram = parseDeploymentDiagram(
      `${HEAD}description: d\ndirection: left-right\nspacing: compact\nelements:\n` +
        '  - {id: s, name: S}\n' +
        '  - {id: n, type: node, name: N, stereotype: device, description: x, color: red, position: {x: 1.4, y: -2}, parent: s}\n' +
        '  - {id: a, type: artifact, name: a.jar, parent: s}\n' +
        'relations:\n  - {id: r, kind: communication-path, from: s, to: n, label: l}\n' +
        '  - {id: d, kind: depends-on, from: a, to: a}\n',
    );
    expect(diagram).toStrictEqual({
      kind: 'deployment-diagram',
      version: 1,
      name: 'A',
      description: 'd',
      direction: 'left-right',
      spacing: 'compact',
      elements: [
        { id: 's', type: 'node', name: 'S' },
        {
          id: 'n',
          type: 'node',
          name: 'N',
          stereotype: 'device',
          description: 'x',
          color: 'red',
          position: { x: 1, y: -2 },
          parent: 's',
        },
        { id: 'a', type: 'artifact', name: 'a.jar', parent: 's' },
      ],
      relations: [
        { id: 'r', kind: 'communication-path', from: 's', to: 'n', label: 'l' },
        { id: 'd', kind: 'depends-on', from: 'a', to: 'a' },
      ],
    });
  });

  it('keeps the position of a node or artifact without anything inside', () => {
    const diagram = parseDeploymentDiagram(
      `${HEAD}elements:\n  - {id: n, name: N, position: {x: 1, y: 2}}\n` +
        '  - {id: a, type: artifact, name: A, position: {x: 3, y: 4}}\n',
    );
    expect(diagram.elements.map((e) => e.position)).toEqual([
      { x: 1, y: 2 },
      { x: 3, y: 4 },
    ]);
  });

  it('opens what names nothing or what does not fit', () => {
    const diagram = parseDeploymentDiagram(
      `${HEAD}elements:\n  - {id: a, name: A, parent: b}\n  - {id: b, name: B, parent: a}\n` +
        '  - {id: f, type: artifact, name: F}\n' +
        '  - {id: n, name: N, parent: f}\n  - {id: c, name: C, parent: nowhere}\n' +
        'relations:\n  - {id: r, kind: communication-path, from: gone, to: f}\n' +
        '  - {id: d, kind: depends-on, from: a, to: b}\n',
    );
    expect(diagram.elements).toHaveLength(5);
    expect(diagram.relations[0]!.from).toBe('gone');
  });

  it.each<[string, string, (string | number)[], RegExp]>([
    ['another kind', 'kind: other\nversion: 1\nname: A', ['kind'], /must be "deployment-diagram"/],
    ['no name', 'kind: deployment-diagram\nversion: 1', ['name'], /name must be a text/],
    ['an unknown field', `${HEAD}nodes: []`, ['nodes'], /nodes is not a known field/],
    ['a list that is none', `${HEAD}elements: {}`, ['elements'], /elements must be a list/],
    ['an element without id', `${HEAD}elements: [{name: E}]`, ['elements', 0, 'id'], /not empty/],
    ['an element without name', `${HEAD}elements: [{id: e}]`, ['elements', 0, 'name'], /not empty/],
    [
      'an unknown type',
      `${HEAD}elements: [{id: e, name: E, type: component}]`,
      ['elements', 0, 'type'],
      /must be one of node, artifact/,
    ],
    [
      'a stereotype of an artifact',
      `${HEAD}elements: [{id: a, type: artifact, name: A, stereotype: s}]`,
      ['elements', 0, 'stereotype'],
      /only a node/,
    ],
    [
      'an empty stereotype of an artifact',
      `${HEAD}elements: [{id: a, type: artifact, name: A, stereotype: ''}]`,
      ['elements', 0, 'stereotype'],
      /only a node/,
    ],
    [
      'a property of a node',
      `${HEAD}elements: [{id: e, name: E, replicas: 3}]`,
      ['elements', 0, 'replicas'],
      /is not a known field/,
    ],
    [
      'a position of an element that others lie in',
      `${HEAD}elements:\n  - {id: c, name: C, parent: p}\n  - {id: p, name: P, position: {x: 0, y: 0}}`,
      ['elements', 1, 'position'],
      /elements\[1\]\.position must not be set/,
    ],
    [
      'a relation of an unknown kind',
      `${HEAD}relations: [{id: r, kind: provides, from: a, to: b}]`,
      ['relations', 0, 'kind'],
      /must be one of communication-path, depends-on/,
    ],
    [
      'a relation without source',
      `${HEAD}relations: [{id: r, kind: depends-on, to: b}]`,
      ['relations', 0, 'from'],
      /not empty/,
    ],
    [
      'a relation without target',
      `${HEAD}relations: [{id: r, kind: depends-on, from: a}]`,
      ['relations', 0, 'to'],
      /not empty/,
    ],
    [
      'an unknown field of a relation',
      `${HEAD}relations: [{id: r, kind: depends-on, from: a, to: b, protocol: x}]`,
      ['relations', 0, 'protocol'],
      /is not a known field/,
    ],
    [
      'an id used twice',
      `${HEAD}elements: [{id: e, name: E}]\nrelations: [{id: e, kind: depends-on, from: e, to: e}]`,
      ['relations', 0, 'id'],
      /already the id of elements\[0\]/,
    ],
  ])('refuses %s with its path', (_what, text, path, message) => {
    const error = refusal(text);
    expect(error.path).toEqual(path);
    expect(error.message).toMatch(message);
  });

  it('asks for an update for a newer version', () => {
    expect(() => parseDeploymentDiagram('kind: deployment-diagram\nversion: 2\nname: A')).toThrow(
      DiagramVersionError,
    );
  });
});

describe('deploymentDiagramKind', () => {
  const model = parseDeploymentDiagram(
    `${HEAD}elements: [{id: e, name: E}]\nrelations: [{id: r, kind: depends-on, from: e, to: e}]`,
  );

  it('finds elements and their paths', () => {
    expect(deploymentDiagramKind.pathOf(model, 'r')).toEqual(['relations', 0]);
    expect(deploymentDiagramKind.pathOf(model, 'x')).toBeUndefined();
    expect(deploymentDiagramKind.elementAt(model, ['elements', 0, 'name'])).toBe('e');
    expect(deploymentDiagramKind.elementAt(model, ['name'])).toBeUndefined();
  });

  it('is not yet a kind that a program opens', () => {
    expect(() => openDocument(HEAD, createKindRegistry([classDiagramKind]))).toThrow(
      /Unknown kind "deployment-diagram"/,
    );
  });
});
