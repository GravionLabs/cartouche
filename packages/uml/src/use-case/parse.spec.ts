import { describe, expect, it } from 'vitest';
import {
  DiagramFormatError,
  DiagramVersionError,
  createKindRegistry,
  openDocument,
} from '@gravionlabs/cartouche-format';
import {
  classDiagramKind,
  parseUseCaseDiagram,
  useCaseDiagramKind,
} from '@gravionlabs/cartouche-uml';

const HEAD = 'kind: use-case-diagram\nversion: 1\nname: A\n';

/** The error of a text that must be refused. */
function refusal(text: string): DiagramFormatError {
  let error: unknown;
  try {
    parseUseCaseDiagram(text);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(DiagramFormatError);
  return error as DiagramFormatError;
}

describe('parseUseCaseDiagram', () => {
  it('gives a minimal document empty lists and no other fields', () => {
    expect(parseUseCaseDiagram(HEAD)).toStrictEqual({
      kind: 'use-case-diagram',
      version: 1,
      name: 'A',
      elements: [],
      relations: [],
    });
  });

  it('reads every field', () => {
    const diagram = parseUseCaseDiagram(
      `${HEAD}description: d\ndirection: left-right\nspacing: compact\nelements:\n` +
        '  - {id: s, type: system, name: S}\n' +
        '  - {id: u, type: use-case, name: U, description: x, color: red, position: {x: 1.4, y: -2}, parent: s}\n' +
        '  - {id: a, type: actor, name: A, stereotype: system}\n' +
        'relations:\n  - {id: r, kind: association, from: a, to: u, label: l}\n',
    );
    expect(diagram).toStrictEqual({
      kind: 'use-case-diagram',
      version: 1,
      name: 'A',
      description: 'd',
      direction: 'left-right',
      spacing: 'compact',
      elements: [
        { id: 's', type: 'system', name: 'S' },
        {
          id: 'u',
          type: 'use-case',
          name: 'U',
          description: 'x',
          color: 'red',
          position: { x: 1, y: -2 },
          parent: 's',
        },
        { id: 'a', type: 'actor', name: 'A', stereotype: 'system' },
      ],
      relations: [{ id: 'r', kind: 'association', from: 'a', to: 'u', label: 'l' }],
    });
  });

  it.each(['association', 'include', 'extend', 'generalization'])(
    'reads a relation of the kind %s',
    (kind) => {
      const diagram = parseUseCaseDiagram(
        `${HEAD}relations: [{id: r, kind: ${kind}, from: a, to: b}]`,
      );
      expect(diagram.relations).toStrictEqual([{ id: 'r', kind, from: 'a', to: 'b' }]);
    },
  );

  it('keeps the position of a system without use cases in it', () => {
    const diagram = parseUseCaseDiagram(
      `${HEAD}elements:\n  - {id: s, type: system, name: S, position: {x: 1, y: 2}}\n` +
        // Only use cases lie in a system, so this actor does not take the position away.
        '  - {id: a, type: actor, name: A, parent: s}\n',
    );
    expect(diagram.elements[0]!.position).toEqual({ x: 1, y: 2 });
  });

  it('keeps the position of what is no system and that use cases wrongly name', () => {
    const diagram = parseUseCaseDiagram(
      `${HEAD}elements:\n  - {id: a, type: actor, name: A, position: {x: 1, y: 2}}\n` +
        '  - {id: u, name: U, parent: a}\n',
    );
    expect(diagram.elements[0]!.position).toEqual({ x: 1, y: 2 });
  });

  it('opens what names nothing or what does not fit', () => {
    const diagram = parseUseCaseDiagram(
      `${HEAD}elements:\n  - {id: a, name: A, parent: b}\n  - {id: b, name: B, parent: a}\n` +
        '  - {id: s, type: system, name: S, parent: s}\n' +
        '  - {id: c, name: C, parent: nowhere}\n' +
        'relations:\n  - {id: r, kind: include, from: gone, to: s}\n',
    );
    expect(diagram.elements).toHaveLength(4);
    expect(diagram.relations[0]!.from).toBe('gone');
  });

  it.each<[string, string, (string | number)[], RegExp]>([
    ['another kind', 'kind: other\nversion: 1\nname: A', ['kind'], /must be "use-case-diagram"/],
    ['no name', 'kind: use-case-diagram\nversion: 1', ['name'], /name must be a text/],
    ['an unknown field', `${HEAD}nodes: []`, ['nodes'], /nodes is not a known field/],
    ['a list that is none', `${HEAD}elements: {}`, ['elements'], /elements must be a list/],
    ['an element without id', `${HEAD}elements: [{name: E}]`, ['elements', 0, 'id'], /not empty/],
    ['an element without name', `${HEAD}elements: [{id: e}]`, ['elements', 0, 'name'], /not empty/],
    [
      'an unknown type',
      `${HEAD}elements: [{id: e, name: E, type: package}]`,
      ['elements', 0, 'type'],
      /must be one of use-case, actor, system/,
    ],
    [
      'a stereotype of a use case',
      `${HEAD}elements: [{id: u, name: U, stereotype: s}]`,
      ['elements', 0, 'stereotype'],
      /only an actor/,
    ],
    [
      'a stereotype of a system',
      `${HEAD}elements: [{id: s, type: system, name: S, stereotype: ''}]`,
      ['elements', 0, 'stereotype'],
      /only an actor/,
    ],
    [
      'an unknown field of an element',
      `${HEAD}elements: [{id: e, name: E, extensionPoints: []}]`,
      ['elements', 0, 'extensionPoints'],
      /is not a known field/,
    ],
    [
      'a position of a system that use cases lie in',
      `${HEAD}elements:\n  - {id: u, name: U, parent: s}\n  - {id: s, type: system, name: S, position: {x: 0, y: 0}}`,
      ['elements', 1, 'position'],
      /elements\[1\]\.position must not be set/,
    ],
    [
      'a relation of an unknown kind',
      `${HEAD}relations: [{id: r, kind: uses, from: a, to: b}]`,
      ['relations', 0, 'kind'],
      /must be one of association, include, extend, generalization/,
    ],
    [
      'a relation without source',
      `${HEAD}relations: [{id: r, kind: include, to: b}]`,
      ['relations', 0, 'from'],
      /not empty/,
    ],
    [
      'an unknown field of a relation',
      `${HEAD}relations: [{id: r, kind: association, from: a, to: b, multiplicity: 1}]`,
      ['relations', 0, 'multiplicity'],
      /is not a known field/,
    ],
    [
      'an id used twice',
      `${HEAD}elements: [{id: e, name: E}]\nrelations: [{id: e, kind: include, from: e, to: e}]`,
      ['relations', 0, 'id'],
      /already the id of elements\[0\]/,
    ],
  ])('refuses %s with its path', (_what, text, path, message) => {
    const error = refusal(text);
    expect(error.path).toEqual(path);
    expect(error.message).toMatch(message);
  });

  it('asks for an update for a newer version', () => {
    expect(() => parseUseCaseDiagram('kind: use-case-diagram\nversion: 2\nname: A')).toThrow(
      DiagramVersionError,
    );
  });
});

describe('useCaseDiagramKind', () => {
  const model = parseUseCaseDiagram(
    `${HEAD}elements: [{id: e, name: E}]\nrelations: [{id: r, kind: include, from: e, to: e}]`,
  );

  it('finds elements and their paths', () => {
    expect(useCaseDiagramKind.pathOf(model, 'r')).toEqual(['relations', 0]);
    expect(useCaseDiagramKind.pathOf(model, 'x')).toBeUndefined();
    expect(useCaseDiagramKind.elementAt(model, ['elements', 0, 'name'])).toBe('e');
    expect(useCaseDiagramKind.elementAt(model, ['name'])).toBeUndefined();
  });

  it('is not yet a kind that a program opens', () => {
    expect(() => openDocument(HEAD, createKindRegistry([classDiagramKind]))).toThrow(
      /Unknown kind "use-case-diagram"/,
    );
  });
});
