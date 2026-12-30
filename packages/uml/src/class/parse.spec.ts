import { describe, expect, it } from 'vitest';
import {
  DiagramFormatError,
  DiagramVersionError,
  createKindRegistry,
  openDocument,
} from '@gravionlabs/cartouche-format';
import {
  classDiagramKind,
  parseClassDiagram,
  serializeClassDiagram,
} from '@gravionlabs/cartouche-uml';
import sample from '../../../../docs/examples/order-domain.uml.yaml?raw';

const HEAD = 'kind: class-diagram\nversion: 1\nname: A\n';

/** The error of a text that must be refused. */
function refusal(text: string): DiagramFormatError {
  let error: unknown;
  try {
    parseClassDiagram(text);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(DiagramFormatError);
  return error as DiagramFormatError;
}

describe('parseClassDiagram', () => {
  it('reads the sample', () => {
    const diagram = parseClassDiagram(sample);
    expect(diagram.name).toBe('Order domain');
    expect(diagram.packages).toHaveLength(3);
    expect(diagram.classes).toHaveLength(7);
    expect(new Set(diagram.relations.map(({ kind }) => kind)).size).toBe(6);
    expect(diagram.classes[1]).toMatchObject({
      id: 'order',
      package: 'pkg-domain',
      color: 'blue',
      position: { x: 80, y: 260 },
      methods: [{ name: 'addLine' }, { name: 'checkout', params: '', returns: 'void' }],
    });
  });

  it('gives a minimal document empty lists and no other fields', () => {
    expect(parseClassDiagram(HEAD)).toStrictEqual({
      kind: 'class-diagram',
      version: 1,
      name: 'A',
      packages: [],
      classes: [],
      relations: [],
    });
  });

  it('leaves out what is empty or the default', () => {
    const diagram = parseClassDiagram(
      `$schema: x\n${HEAD}description: ''\nclasses:\n  - {id: c, name: C, abstract: false, notes: []}\n` +
        'relations:\n  - {id: r, kind: association, from: c, to: c, multiplicity: {}}\n',
    );
    expect(diagram).not.toHaveProperty('description');
    expect(diagram).not.toHaveProperty('$schema');
    expect(diagram.classes[0]).toStrictEqual({ id: 'c', name: 'C', attributes: [], methods: [] });
    expect(diagram.relations[0]).not.toHaveProperty('multiplicity');
  });

  it('opens dangling references, which validation reports', () => {
    const diagram = parseClassDiagram(
      `${HEAD}classes:\n  - {id: c, name: C, package: nowhere}\n` +
        'relations:\n  - {id: r, kind: dependency, from: c, to: gone}\n',
    );
    expect(diagram.relations[0]!.to).toBe('gone');
  });

  it('says of an unknown field that a newer Cartouche may know it', () => {
    let failure: unknown;
    try {
      parseClassDiagram(`${HEAD}classes: [{id: c, name: C, static: true}]`);
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(DiagramFormatError);
    expect(failure).toMatchObject({
      message: 'classes[0].static is not a known field; a newer Cartouche may know it',
      path: ['classes', 0, 'static'],
    });
  });

  it.each<[string, string, (string | number)[], RegExp]>([
    ['another kind', 'kind: other\nversion: 1\nname: A', ['kind'], /must be "class-diagram"/],
    ['no version', 'kind: class-diagram\nname: A', ['version'], /version must be 1/],
    ['version 0', 'kind: class-diagram\nversion: 0\nname: A', ['version'], /must be 1/],
    ['no name', 'kind: class-diagram\nversion: 1', ['name'], /name must be a text/],
    ['an unknown field', `${HEAD}colour: red`, ['colour'], /colour is not a known field/],
    ['a list that is none', `${HEAD}classes: {}`, ['classes'], /classes must be a list/],
    ['an empty list value', `${HEAD}classes:`, ['classes'], /must be a list/],
    [
      'a class that is none',
      `${HEAD}classes: [x]`,
      ['classes', 0],
      /classes\[0\] must be a mapping/,
    ],
    ['a class without id', `${HEAD}classes: [{name: C}]`, ['classes', 0, 'id'], /not empty/],
    [
      'an unknown field of a class',
      `${HEAD}classes: [{id: c, name: C, fields: []}]`,
      ['classes', 0, 'fields'],
      /classes\[0\]\.fields is not a known field/,
    ],
    [
      'a wrong visibility',
      `${HEAD}classes: [{id: c, name: C, methods: [{visibility: public, name: m}]}]`,
      ['classes', 0, 'methods', 0, 'visibility'],
      /classes\[0\]\.methods\[0\]\.visibility must be one of/,
    ],
    [
      'a number as type',
      `${HEAD}classes: [{id: c, name: C, attributes: [{visibility: +, name: a, type: 1}]}]`,
      ['classes', 0, 'attributes', 0, 'type'],
      /type must be text/,
    ],
    [
      'an empty note',
      `${HEAD}classes: [{id: c, name: C, notes: ['']}]`,
      ['classes', 0, 'notes', 0],
      /not empty/,
    ],
    [
      'a wrong color',
      `${HEAD}classes: [{id: c, name: C, color: black}]`,
      ['classes', 0, 'color'],
      /#rrggbb/,
    ],
    [
      'a position that is not finite',
      `${HEAD}classes: [{id: c, name: C, position: {x: .inf, y: 0}}]`,
      ['classes', 0, 'position', 'x'],
      /must be a number/,
    ],
    [
      'a negative size',
      `${HEAD}packages: [{id: p, name: P, size: {width: 1, height: -1}}]`,
      ['packages', 0, 'size', 'height'],
      /negative/,
    ],
    [
      'an unknown kind of relation',
      `${HEAD}relations: [{id: r, kind: uses, from: a, to: b}]`,
      ['relations', 0, 'kind'],
      /must be one of/,
    ],
    [
      'a number as multiplicity',
      `${HEAD}relations: [{id: r, kind: association, from: a, to: b, multiplicity: {to: 1}}]`,
      ['relations', 0, 'multiplicity', 'to'],
      /must be text/,
    ],
    [
      'an id used twice',
      `${HEAD}packages: [{id: a, name: P}]\nclasses: [{id: a, name: C}]`,
      ['classes', 0, 'id'],
      /classes\[0\]\.id "a" is already the id of packages\[0\]/,
    ],
  ])('refuses %s and names the path', (_what, text, path, message) => {
    const error = refusal(text);
    expect(error.path).toEqual(path);
    expect(error.message).toMatch(message);
  });

  it('asks for a newer Cartouche, whatever else the file holds', () => {
    const error = refusal('kind: class-diagram\nversion: 2\nname: A\nnew: field\n');
    expect(error).toBeInstanceOf(DiagramVersionError);
    expect(error.message).toMatch(/Update Cartouche/);
  });

  it.each(['', '- a\n', 'text\n'])('refuses a document that is no mapping: %j', (text) => {
    expect(refusal(text).message).toBe('The document must be a mapping');
  });
});

describe('the registered kind', () => {
  const registry = createKindRegistry([classDiagramKind]);

  it('opens a document by its field "kind"', () => {
    const { kind, model } = openDocument(sample, registry);
    expect(kind.id).toBe('class-diagram');
    expect(model).toEqual(parseClassDiagram(sample));
  });

  it('claims no document without the field', () => {
    expect(() => openDocument('version: 1\nname: A\n', registry)).toThrow(/"kind" is missing/);
  });

  it('finds elements by id and by path', () => {
    const model = parseClassDiagram(sample);
    for (const id of ['pkg-domain', 'order', 'order-lines']) {
      const path = classDiagramKind.pathOf(model, id)!;
      expect(classDiagramKind.elementAt(model, [...path, 'name'])).toBe(id);
    }
    expect(classDiagramKind.pathOf(model, 'gone')).toBeUndefined();
    expect(classDiagramKind.elementAt(model, ['name'])).toBeUndefined();
    expect(classDiagramKind.elementAt(model, ['classes', 99])).toBeUndefined();
  });
});

describe('navigable', () => {
  const relation = (value: string) =>
    `${HEAD}relations:\n  - { id: r, kind: association, from: a, to: b, navigable: ${value} }\n`;

  it.each(['to', 'from', 'both'])('reads %s', (value) => {
    expect(parseClassDiagram(relation(value)).relations[0]?.navigable).toBe(value);
  });

  it.each(['none', 'true', '""', '[to]', 'null'])('refuses %s with its path', (value) => {
    expect(refusal(relation(value)).message).toContain('relations[0].navigable');
  });
});

describe('bends', () => {
  const relation = (value: string) =>
    `${HEAD}relations:\n  - { id: r, kind: association, from: a, to: b, bends: ${value} }\n`;

  it('reads the points in their order, in whole numbers', () => {
    const [read] = parseClassDiagram(relation('[{ x: 1.5, y: -0.4 }, { x: -20, y: 7 }]')).relations;
    expect(read!.bends).toStrictEqual([
      { x: 2, y: 0 },
      { x: -20, y: 7 },
    ]);
  });

  it('takes an empty list as none', () => {
    expect(parseClassDiagram(relation('[]')).relations[0]).not.toHaveProperty('bends');
  });

  it.each<[string, (string | number)[], string]>([
    ['{ x: 1, y: 2 }', [], 'relations[0].bends must be a list'],
    ['null', [], 'relations[0].bends must be a list'],
    ['[null]', [0], 'relations[0].bends[0] must be a mapping'],
    ['[{ x: 1, y: 2 }, 3]', [1], 'relations[0].bends[1] must be a mapping'],
    ['[{ x: 1 }]', [0, 'y'], 'relations[0].bends[0].y must be a number'],
    ['[{ x: .inf, y: 2 }]', [0, 'x'], 'relations[0].bends[0].x must be a number'],
    [
      '[{ x: 1, y: 2, z: 3 }]',
      [0, 'z'],
      'relations[0].bends[0].z is not a known field; a newer Cartouche may know it',
    ],
  ])('refuses %s with its path', (value, path, message) => {
    const error = refusal(relation(value));
    expect(error.path).toEqual(['relations', 0, 'bends', ...path]);
    expect(error.message).toBe(message);
  });
});

describe('static and abstract members', () => {
  const file = (member: string) =>
    `kind: class-diagram\nversion: 1\nname: A\nclasses:\n  - id: a\n    name: A\n    ${member}\n`;
  const attribute = (fields: string) => file(`attributes: [{ visibility: +, name: n, ${fields} }]`);
  const method = (fields: string) => file(`methods: [{ visibility: +, name: n, ${fields} }]`);

  it('reads the marks and leaves `false` out', () => {
    const marked = parseClassDiagram(method('static: true, abstract: true')).classes[0]!;
    expect(marked.methods[0]).toMatchObject({ static: true, abstract: true });
    const plain = parseClassDiagram(method('static: false, abstract: false')).classes[0]!;
    expect(plain.methods[0]).toEqual({ visibility: '+', name: 'n', params: '', returns: '' });
    expect(parseClassDiagram(attribute('static: true')).classes[0]!.attributes[0]).toEqual({
      visibility: '+',
      static: true,
      name: 'n',
      type: '',
    });
    expect(
      parseClassDiagram(attribute('static: false')).classes[0]!.attributes[0],
    ).not.toHaveProperty('static');
  });

  it('writes them after the visibility, static first', () => {
    const text = serializeClassDiagram(parseClassDiagram(method('abstract: true, static: true')));
    expect(text).toContain(
      '      - visibility: +\n        static: true\n        abstract: true\n        name: n\n',
    );
    expect(
      serializeClassDiagram(parseClassDiagram(method('static: false, abstract: false'))),
    ).not.toMatch(/static|abstract/);
  });

  it.each([
    [attribute('static: yes please'), 'classes[0].attributes[0].static'],
    [attribute('abstract: true'), 'classes[0].attributes[0].abstract'],
    [method('static: 1'), 'classes[0].methods[0].static'],
    [method('abstract: null'), 'classes[0].methods[0].abstract'],
  ])('refuses %j with its path', (text, path) => {
    expect(() => parseClassDiagram(text)).toThrow(path);
  });
});
