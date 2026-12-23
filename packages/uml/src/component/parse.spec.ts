import { describe, expect, it } from 'vitest';
import {
  DiagramFormatError,
  DiagramVersionError,
  createKindRegistry,
  openDocument,
} from '@gravionlabs/cartouche-format';
import {
  classDiagramKind,
  componentDiagramKind,
  parseComponentDiagram,
} from '@gravionlabs/cartouche-uml';

const HEAD = 'kind: component-diagram\nversion: 1\nname: A\n';

/** The error of a text that must be refused. */
function refusal(text: string): DiagramFormatError {
  let error: unknown;
  try {
    parseComponentDiagram(text);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(DiagramFormatError);
  return error as DiagramFormatError;
}

describe('parseComponentDiagram', () => {
  it('gives a minimal document empty lists and no other fields', () => {
    expect(parseComponentDiagram(HEAD)).toStrictEqual({
      kind: 'component-diagram',
      version: 1,
      name: 'A',
      elements: [],
      relations: [],
    });
  });

  it('reads every field', () => {
    const diagram = parseComponentDiagram(
      `${HEAD}description: d\ndirection: left-right\nspacing: compact\nelements:\n` +
        '  - {id: p, type: package, name: P}\n' +
        '  - {id: c, type: component, name: C, stereotype: service, description: x, color: red, position: {x: 1.4, y: -2}, parent: p}\n' +
        '  - {id: i, type: interface, name: I}\n' +
        'relations:\n  - {id: r, kind: provides, from: c, to: i, label: l}\n',
    );
    expect(diagram).toStrictEqual({
      kind: 'component-diagram',
      version: 1,
      name: 'A',
      description: 'd',
      direction: 'left-right',
      spacing: 'compact',
      elements: [
        { id: 'p', type: 'package', name: 'P' },
        {
          id: 'c',
          type: 'component',
          name: 'C',
          stereotype: 'service',
          description: 'x',
          color: 'red',
          position: { x: 1, y: -2 },
          parent: 'p',
        },
        { id: 'i', type: 'interface', name: 'I' },
      ],
      relations: [{ id: 'r', kind: 'provides', from: 'c', to: 'i', label: 'l' }],
    });
  });

  it('keeps the position of a package or component without anything inside', () => {
    const diagram = parseComponentDiagram(
      `${HEAD}elements:\n  - {id: p, type: package, name: P, position: {x: 1, y: 2}}\n` +
        '  - {id: c, name: C, position: {x: 3, y: 4}}\n',
    );
    expect(diagram.elements.map((e) => e.position)).toEqual([
      { x: 1, y: 2 },
      { x: 3, y: 4 },
    ]);
  });

  it('opens what names nothing or what does not fit', () => {
    const diagram = parseComponentDiagram(
      `${HEAD}elements:\n  - {id: a, name: A, parent: b}\n  - {id: b, name: B, parent: a}\n` +
        '  - {id: i, type: interface, name: I}\n' +
        '  - {id: p, type: package, name: P, parent: i}\n  - {id: c, name: C, parent: nowhere}\n' +
        'relations:\n  - {id: r, kind: requires, from: gone, to: a}\n',
    );
    expect(diagram.elements).toHaveLength(5);
    expect(diagram.relations[0]!.from).toBe('gone');
  });

  it.each<[string, string, (string | number)[], RegExp]>([
    ['another kind', 'kind: other\nversion: 1\nname: A', ['kind'], /must be "component-diagram"/],
    ['no name', 'kind: component-diagram\nversion: 1', ['name'], /name must be a text/],
    ['an unknown field', `${HEAD}nodes: []`, ['nodes'], /nodes is not a known field/],
    ['a list that is none', `${HEAD}elements: {}`, ['elements'], /elements must be a list/],
    ['an element without id', `${HEAD}elements: [{name: E}]`, ['elements', 0, 'id'], /not empty/],
    ['an element without name', `${HEAD}elements: [{id: e}]`, ['elements', 0, 'name'], /not empty/],
    [
      'an unknown type',
      `${HEAD}elements: [{id: e, name: E, type: node}]`,
      ['elements', 0, 'type'],
      /must be one of component, package, interface/,
    ],
    [
      'a stereotype of a package',
      `${HEAD}elements: [{id: p, type: package, name: P, stereotype: s}]`,
      ['elements', 0, 'stereotype'],
      /only a component/,
    ],
    [
      'a stereotype of an interface',
      `${HEAD}elements: [{id: i, type: interface, name: I, stereotype: ''}]`,
      ['elements', 0, 'stereotype'],
      /only a component/,
    ],
    [
      'an unknown field of an element',
      `${HEAD}elements: [{id: e, name: E, ports: []}]`,
      ['elements', 0, 'ports'],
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
      `${HEAD}relations: [{id: r, kind: uses, from: a, to: b}]`,
      ['relations', 0, 'kind'],
      /must be one of provides, requires, depends-on/,
    ],
    [
      'a relation without target',
      `${HEAD}relations: [{id: r, kind: requires, from: a}]`,
      ['relations', 0, 'to'],
      /not empty/,
    ],
    [
      'an unknown field of a relation',
      `${HEAD}relations: [{id: r, kind: requires, from: a, to: b, guard: x}]`,
      ['relations', 0, 'guard'],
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
    expect(() => parseComponentDiagram('kind: component-diagram\nversion: 2\nname: A')).toThrow(
      DiagramVersionError,
    );
  });
});

describe('componentDiagramKind', () => {
  const model = parseComponentDiagram(
    `${HEAD}elements: [{id: e, name: E}]\nrelations: [{id: r, kind: depends-on, from: e, to: e}]`,
  );

  it('finds elements and their paths', () => {
    expect(componentDiagramKind.pathOf(model, 'r')).toEqual(['relations', 0]);
    expect(componentDiagramKind.pathOf(model, 'x')).toBeUndefined();
    expect(componentDiagramKind.elementAt(model, ['elements', 0, 'name'])).toBe('e');
    expect(componentDiagramKind.elementAt(model, ['name'])).toBeUndefined();
  });

  it('is not yet a kind that a program opens', () => {
    expect(() => openDocument(HEAD, createKindRegistry([classDiagramKind]))).toThrow(
      /Unknown kind "component-diagram"/,
    );
  });
});
