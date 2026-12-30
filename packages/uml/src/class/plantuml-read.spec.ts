import { DiagramFormatError } from '@gravionlabs/cartouche-format';
import {
  CLASS_DIAGRAM_KIND,
  classDiagramKind,
  classDiagramViewKind,
  parseClassDiagram,
  readClassDiagramPlantUml,
  serializeClassDiagram,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';

const text = (...lines: string[]) => ['@startuml', ...lines, '@enduml', ''].join('\n');
const read = (...lines: string[]) => readClassDiagramPlantUml(text(...lines), { name: 'file' });
const model = (...lines: string[]) => read(...lines).model;
const only = (...lines: string[]) => model(...lines).classes[0]!;

/** What reading throws; nothing when it gives a model. */
function thrownBy(input: string): unknown {
  try {
    readClassDiagramPlantUml(input);
    return undefined;
  } catch (error) {
    return error;
  }
}

describe('readClassDiagramPlantUml, classes', () => {
  it.each([
    ['class A', { name: 'A' }],
    ['abstract class A', { name: 'A', abstract: true }],
    ['abstract A', { name: 'A', abstract: true }],
    ['interface A', { name: 'A', stereotype: 'interface' }],
    ['enum A', { name: 'A', stereotype: 'enumeration' }],
    ['annotation A', { name: 'A', stereotype: 'annotation' }],
    ['interface A <<port>>', { name: 'A', stereotype: 'port' }],
    ['class "An order" as o', { id: 'o', name: 'An order' }],
    ['class o as "An order"', { id: 'o', name: 'An order' }],
    ['class Box<T>', { id: 'Box', name: 'Box<T>' }],
    ['class Box<Map<K, V>> {}', { id: 'Box', name: 'Box<Map<K, V>>' }],
    ['class "Box" as b<T>', { id: 'b', name: 'Box<T>' }],
  ])('reads %s', (line, expected) => {
    expect(only(line)).toMatchObject(expected);
  });

  it('reads members with visibility and marks', () => {
    const { attributes, methods } = only(
      'class A {',
      '  -id : string',
      '  {static} #count',
      '  # {static} total: int',
      '  {field} ~call : () => void',
      '  +save(order : Order) : Promise',
      '  {abstract} -check()',
      '  {method} {static} name',
      "  ' a comment",
      '}',
    );

    expect(attributes).toEqual([
      { visibility: '-', name: 'id', type: 'string' },
      { visibility: '#', static: true, name: 'count', type: '' },
      { visibility: '#', static: true, name: 'total', type: 'int' },
      { visibility: '~', name: 'call', type: '() => void' },
    ]);
    expect(methods).toEqual([
      { visibility: '+', name: 'save', params: 'order : Order', returns: 'Promise' },
      { visibility: '-', abstract: true, name: 'check', params: '', returns: '' },
      { visibility: '+', static: true, name: 'name', params: '', returns: '' },
    ]);
  });

  it('reads the values of an enumeration, also with another stereotype', () => {
    for (const head of ['enum S', 'enum S <<state>>', 'class S <<enum>>']) {
      const c = only(`${head} {`, '  OPEN', '  {field} done (all)', '  +code : int', '}');

      expect(c.values).toEqual(['OPEN', 'done (all)']);
      expect(c.attributes).toEqual([{ visibility: '+', name: 'code', type: 'int' }]);
    }
  });

  it('adds the members of a class that is stated twice', () => {
    const { classes } = model('class A {', 'x', '}', 'class A {', 'y', '}');

    expect(classes.map((c) => c.attributes.map(({ name }) => name))).toEqual([['x', 'y']]);
  });

  it('reads one-line notes of a class', () => {
    expect(
      only('class A', 'note left of A : one\\ntwo', 'note bottom of A : end note').notes,
    ).toEqual(['one\ntwo', 'end note']);
  });
});

describe('readClassDiagramPlantUml, packages', () => {
  it('reads packages and namespaces inside one another', () => {
    const { packages, classes } = model(
      'package "The domain" as d {',
      '  namespace orders {',
      '    class Order',
      '  }',
      '  package Empty {}',
      '}',
      'class Loose',
    );

    expect(packages).toEqual([
      { id: 'd', name: 'The domain' },
      { id: 'd.orders', name: 'orders', parent: 'd' },
      { id: 'd.Empty', name: 'Empty', parent: 'd' },
    ]);
    expect(classes.map((c) => [c.name, c.package])).toEqual([
      ['Order', 'd.orders'],
      ['Loose', undefined],
    ]);
  });

  it('keeps classes of the same name in two packages apart, and finds them from within', () => {
    const { classes, relations } = model(
      'package a {',
      '  class X',
      '  class Y',
      '  X -- Y',
      '}',
      'package b {',
      '  class X',
      '  X --|> Y',
      '}',
    );

    expect(classes.map((c) => [c.id, c.package])).toEqual([
      ['X', 'a'],
      ['Y', 'a'],
      ['X-2', 'b'],
    ]);
    expect(relations.map(({ from, to }) => [from, to])).toEqual([
      ['X', 'Y'],
      ['X-2', 'Y'],
    ]);
  });

  it('moves a class into the package in which it is declared after a mention', () => {
    const { classes } = model('A -- B', 'package p {', '  class A', '}');

    expect(classes.map((c) => [c.name, c.package])).toEqual([
      ['A', 'p'],
      ['B', undefined],
    ]);
  });
});

describe('readClassDiagramPlantUml, relations', () => {
  it.each([
    ['A -- B', { kind: 'association', from: 'A', to: 'B' }],
    ['A - B', { kind: 'association', from: 'A', to: 'B' }],
    ['A ---- B', { kind: 'association', from: 'A', to: 'B' }],
    ['A --> B', { kind: 'association', from: 'A', to: 'B', navigable: 'to' }],
    ['A <-- B', { kind: 'association', from: 'A', to: 'B', navigable: 'from' }],
    ['A <--> B', { kind: 'association', from: 'A', to: 'B', navigable: 'both' }],
    ['A ..> B', { kind: 'dependency', from: 'A', to: 'B' }],
    ['A <. B', { kind: 'dependency', from: 'B', to: 'A' }],
    ['A --|> B', { kind: 'inheritance', from: 'A', to: 'B' }],
    ['A <|--- B', { kind: 'inheritance', from: 'B', to: 'A' }],
    ['A ..|> B', { kind: 'realization', from: 'A', to: 'B' }],
    ['A <|.. B', { kind: 'realization', from: 'B', to: 'A' }],
    ['A o-- B', { kind: 'aggregation', from: 'A', to: 'B' }],
    ['A --o B', { kind: 'aggregation', from: 'B', to: 'A' }],
    ['A *-- B', { kind: 'composition', from: 'A', to: 'B' }],
    ['A --* B', { kind: 'composition', from: 'B', to: 'A' }],
    ['A<|--B', { kind: 'inheritance', from: 'B', to: 'A' }],
  ])('reads %s', (line, expected) => {
    // Each needs a line that says it is a class diagram.
    const [relation] = model('class A', line).relations;

    expect(relation).toEqual({ id: expect.any(String), ...expected });
  });

  it('reads multiplicities and the label, and turns them with a mirrored arrow', () => {
    const [relation] = model('class A', 'A "0..*" --* "1" B : has <b>').relations;

    expect(relation).toMatchObject({
      from: 'B',
      to: 'A',
      label: 'has <b>',
      multiplicity: { from: '1', to: '0..*' },
    });
  });

  it('takes a quoted text for a name where no name follows it', () => {
    const { classes, relations } = model('class "An order" ', '"An order" "1" -- "A line"');

    expect(classes.map(({ name }) => name)).toEqual(['An order', 'A line']);
    expect(relations[0]?.multiplicity).toEqual({ from: '1' });
  });
});

describe('readClassDiagramPlantUml, the diagram', () => {
  it('takes the name from the title, else from the file', () => {
    expect(model('title Shop').name).toBe('Shop');
    expect(model().name).toBe('file');
    expect(readClassDiagramPlantUml(text()).model.name).toBe('Untitled');
  });

  it.each(['.nan', 'o-ring'])('reads the title %s, which starts like an arrow', (title) => {
    expect(model(`title ${title}`).name).toBe(title);
  });

  it('takes "title" before an arrow for the name of a class', () => {
    expect(model('class A', 'title --> A').classes.map(({ name }) => name)).toEqual(['A', 'title']);
  });

  it.each([
    ['left to right direction', 'left-right'],
    ['top to bottom direction', 'top-bottom'],
  ])('reads %s', (line, direction) => {
    expect(model(line).direction).toBe(direction);
  });

  it.each([
    [['skinparam monochrome true'], 'Skin parameters are left out.'],
    [['skinparam class {', 'x {', 'a b', '}', '}'], 'Skin parameters are left out.'],
    [
      ['skinparam {', 'class {', 'a b', '}', 'component {', 'a b', '}', '}'],
      'Skin parameters are left out.',
    ],
    [['hide empty members'], 'The "hide" commands are left out.'],
    [['show members'], 'The "show" commands are left out.'],
    [['<style>', 'class { }', '</style>'], 'Styles are left out.'],
    [['class A << (C,#FF0000) entity >>'], 'Styles are left out.'],
    [['!theme plain'], 'Themes are left out.'],
    [['!include other.puml'], 'Includes are left out; nothing is loaded.'],
    [['!includeurl http://x/y.puml'], 'Includes are left out; nothing is loaded.'],
    [['!define X y'], 'Definitions of the preprocessor are left out.'],
    [['class A <<a>> <<b>>'], 'Only the first stereotype of a class is kept.'],
  ])('leaves %j out with one notice', (lines, note) => {
    const { model, notes } = read(...lines, ...lines, 'class Z');

    expect(notes).toEqual([note]);
    expect(model.classes.at(-1)?.name).toBe('Z');
  });

  it('gives a model that the file holds', () => {
    const { model } = read('package p {', 'enum E {', 'a', '}', '}', 'E "1" -- "*" F : x');

    expect(parseClassDiagram(serializeClassDiagram(model))).toStrictEqual(model);
    expect(model.kind).toBe(CLASS_DIAGRAM_KIND);
  });
});

describe('readClassDiagramPlantUml, errors', () => {
  it.each([
    [['!if %true()'], 'not read: their result is not known', 2, 1],
    [['class A {', '  !procedure $x()'], 'not read: their result is not known', 3, 3],
    [['!while $i'], 'not read: their result is not known', 2, 1],
    [['!unquoted function f()'], 'not read: their result is not known', 2, 1],
    [['!$x = 1'], 'This statement of the preprocessor is not read', 2, 1],
    [['class A {', '{classifier} x', '}'], 'This mark of a member', 3, 1],
    [['class A {', '-', '}'], 'The member has no name', 3, 1],
    [['class A {', 'f(', '}'], 'The ")" of the parameters is missing', 3, 1],
    [['class A {'], 'The "}" of a class is missing', 3, 1],
    [['package p {', 'class A'], 'The "}" of a package or "together" is missing', 4, 1],
    [['class A', '}'], 'There is nothing for this "}" to close', 3, 1],
    [['class A', '<style>'], 'The "</style>" is missing', 4, 1],
    [['class A', 'skinparam x {'], 'The "}" of "skinparam" is missing', 4, 1],
    [['package p'], 'A "{" is expected', 2, 10],
    [['class <<a>>'], 'A name is expected', 2, 7],
    [['class A<T'], 'The ">" of the generic parameters is missing', 2, 8],
    [['class A <<x'], 'A stereotype is written as <<name>>', 2, 9],
    [['package p {', '}', 'class A', 'A -- p'], 'Relations of a package are not read', 5, 1],
    [['class A', 'mainframe x'], 'This statement is not read', 3, 1],
    [['class A', 'A -foo-> B'], 'Unexpected text', 3, 7],
    [['class A', 'A -up.> B'], 'This statement is not read', 3, 1],
    [['class A extends'], 'A name is expected', 2, 16],
    [['class A extends B,'], 'A name is expected', 2, 19],
    [['class A', 'set separator /'], 'This statement is not read', 3, 1],
    [['class A', 'url A [[x]]'], 'This statement is not read', 3, 1],
    [['class A', 'note "x"'], 'This note is not read', 3, 6],
    [['class A', 'note on A'], 'This note is not read', 3, 6],
    [['class A', 'note left of A', 'x'], 'The "end note" is missing', 3, 6],
    [['class A', '  legend', 'x'], 'The "end legend" is missing', 3, 3],
    [['class A', 'together x'], 'A "{" is expected', 3, 10],
    [['class A', 'C .. (A)'], 'This statement is not read', 3, 1],
    [['class A', 'A :'], 'The member has no name', 3, 4],
    [[`class ${'a.'.repeat(20)}a.C`], 'Packages are nested too deeply', 2, 50],
    [[`class ${'a'.repeat(1000)}.C`], 'The names of nested packages are too long', 2, 1009],
    [Array<string>(21).fill('together {'), 'Packages are nested too deeply', 22, 11],
    [['title'], 'The title is written on the line', 2, 1],
    [['class ""'], 'A name is expected', 2, 7],
    [['class "x" as ""'], 'A name is expected', 2, 14],
    [['package "p" as "" {', '}'], 'A name is expected', 2, 16],
    [['class A', 'A -- ""'], 'A name is expected', 3, 6],
    [['class A', 'A -- " "'], 'A name is expected', 3, 6],
    [['class A', '"" --|> A'], 'A name is expected', 3, 1],
  ])('refuses %j', (lines, message, line, column) => {
    expect(() => read(...lines)).toThrow(
      expect.objectContaining({
        message: expect.stringContaining(message),
        range: expect.objectContaining({ line, column }),
      }),
    );
  });

  it('refuses packages that are nested too deeply', () => {
    expect(() => read(...Array<string>(21).fill('package p {'))).toThrow('nested too deeply');
  });

  it.each([
    ['spaces', ' '.repeat(200_000) + 'x'],
    ['generics', `class A${'<'.repeat(100_000)}`],
    ['stereotypes', `class A ${'<<a>>'.repeat(30_000)}`],
    ['a long name', `class ${'a.'.repeat(100_000)}`],
    ['a long qualified name', `class ${'a.'.repeat(100_000)}b`],
    ['directions', `class A\nA ${'-up'.repeat(100_000)} B`],
    ['open links', `class A ${'[['.repeat(100_000)}`],
    ['many names after extends', `class A extends ${'B,'.repeat(30_000)}B`],
    ['separator lines', `class A {\n--${'-'.repeat(200_000)}x\n}`],
    ['comments', "A -- B /' c '/\n".repeat(30_000)],
    ['open parentheses', `class A {\n${'('.repeat(200_000)}`],
    ['one relation again and again', 'class A\n' + 'A -- B\n'.repeat(30_000)],
  ])('takes no longer than linear for %s', (_, body) => {
    const start = Date.now();
    const error = thrownBy(text(body));
    expect(error === undefined || error instanceof DiagramFormatError).toBe(true);
    expect(Date.now() - start).toBeLessThan(2000);
  });
});

describe('the PlantUML importer of class diagrams', () => {
  const importer = classDiagramKind.importers!.find(({ id }) => id === 'plantuml')!;
  const file = (content: string) => [{ name: 'shop.plantuml', content }];

  it('reads *.puml and *.plantuml files and names the diagram after them', async () => {
    expect(importer.filePatterns).toEqual(['*.puml', '*.plantuml']);
    expect(importer.accepts?.(file(text('class A')))).toBe(true);
    expect((await importer.import(file(text('class A')))).model.name).toBe('shop');
  });

  it.each([text('A -> B'), 'class A'])('does not accept %j', (content) => {
    expect(importer.accepts?.(file(content))).toBe(false);
  });

  it('is not part of the kind without readers', () => {
    expect(classDiagramViewKind.importers).toBeUndefined();
  });
});
