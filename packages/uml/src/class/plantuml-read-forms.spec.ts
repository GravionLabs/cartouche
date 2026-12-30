// The forms of hand-written PlantUML: what is read, and what is left out with a notice.

import {
  parseClassDiagram,
  readClassDiagramPlantUml,
  serializeClassDiagram,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';

const text = (...lines: string[]) => ['@startuml', ...lines, '@enduml', ''].join('\n');
const read = (...lines: string[]) => readClassDiagramPlantUml(text(...lines));
const model = (...lines: string[]) => read(...lines).model;
/** The relations as `from kind to`, with the navigable ends. */
const relations = (...lines: string[]) =>
  model(...lines).relations.map(({ from, kind, to, navigable }) =>
    [from, kind, to, navigable].filter(Boolean).join(' '),
  );
const names = (...lines: string[]) => model(...lines).classes.map(({ name }) => name);
/** Each class with its package. */
const placed = (...lines: string[]) =>
  model(...lines).classes.map(({ name, package: within }) => [name, within]);

describe('readClassDiagramPlantUml, extends and implements', () => {
  it('reads several names, also with generics, a stereotype and a body', () => {
    const lines = ['class A<T> <<s>> extends B, "C c" implements D, p.E {', 'x', '}'];

    expect(relations(...lines)).toEqual([
      'A inheritance B',
      'A inheritance C c',
      'A realization D',
      'A realization E',
    ]);
    expect(model(...lines).classes.map((c) => [c.name, c.stereotype, c.package])).toEqual([
      ['A<T>', 's', undefined],
      ['B', undefined, undefined],
      ['C c', undefined, undefined],
      ['D', 'interface', undefined],
      ['E', 'interface', 'p'],
    ]);
    expect(model(...lines).classes[0]?.attributes).toHaveLength(1);
  });

  it('takes what an interface extends for an interface, until it is declared otherwise', () => {
    const stereotypes = (...lines: string[]) => model(...lines).classes.map((c) => c.stereotype);

    expect(stereotypes('interface A extends B')).toEqual(['interface', 'interface']);
    expect(stereotypes('class A implements B', 'class B')).toEqual([undefined, undefined]);
    expect(stereotypes('class B', 'class A implements B')).toEqual([undefined, undefined]);
  });
});

describe('readClassDiagramPlantUml, members outside of the body', () => {
  it('reads Class : member', () => {
    const { classes } = model(
      'A : -id : int',
      'A : +save(x : A::B)',
      'enum S',
      'S : OPEN',
      '"B b" : {static} count',
    );

    expect(classes.map((c) => c.name)).toEqual(['A', 'S', 'B b']);
    expect(classes[0]).toMatchObject({
      attributes: [{ visibility: '-', name: 'id', type: 'int' }],
      methods: [{ visibility: '+', name: 'save', params: 'x : A::B', returns: '' }],
    });
    expect(classes[1]?.values).toEqual(['OPEN']);
    expect(classes[2]?.attributes).toEqual([
      { visibility: '+', static: true, name: 'count', type: '' },
    ]);
  });

  it('takes a keyword before ":" for the name of a class', () => {
    expect(names('class A', 'note : x', 'hide : y', 'scale : z')).toEqual([
      'A',
      'note',
      'hide',
      'scale',
    ]);
  });
});

describe('readClassDiagramPlantUml, arrows', () => {
  it.each([
    ['A -left-> B', 'A association B to'],
    ['A -l-> B', 'A association B to'],
    ['A -ri-> B', 'A association B to'],
    ['A <-up- B', 'A association B from'],
    ['A -do- B', 'A association B'],
    ['A .u.> B', 'A dependency B'],
    ['A <|-down- B', 'B inheritance A'],
    ['A -r-|> B', 'A inheritance B'],
    ['A *-left- B', 'A composition B'],
    ['A -[#red]-> B', 'A association B to'],
    ['A -[#red,bold]right-> B', 'A association B to'],
    ['A -right[#red]-> B', 'A association B to'],
    ['A -[dashed]-> B', 'A dependency B'],
    ['A -[#red,dashed]-|> B', 'A realization B'],
    ['A <|---------- B', 'B inheritance A'],
    ['A ----------|> B', 'A inheritance B'],
    ['A ^-- B', 'B inheritance A'],
    ['A --^ B', 'A inheritance B'],
    ['A -->B', 'A association B to'],
    ['A::id --> B::"the key"', 'A association B to'],
    ['A::id<|--B', 'B inheritance A'],
    ['A --> B #red;line.dashed', 'A association B to'],
  ])('reads %s', (line, expected) => {
    expect(relations('class A', 'class B', line)).toEqual([expected]);
    expect(names('class A', 'class B', line)).toEqual(['A', 'B']);
  });

  it.each([
    ['A -[#red]-> B', 'A association B to', 'Colors and styles of single elements are left out.'],
    ['A +-- B', 'A association B', 'The ends "+", "#", "x" and "}" of relations'],
    ['A --+ B', 'A association B', 'The ends "+", "#", "x" and "}" of relations'],
    ['A #-- B', 'A association B', 'The ends "+", "#", "x" and "}" of relations'],
    ['A x-- B', 'A association B', 'The ends "+", "#", "x" and "}" of relations'],
    ['A }-- B', 'A association B', 'The ends "+", "#", "x" and "}" of relations'],
    ['A .. B', 'A dependency B', 'A dashed line without an arrow'],
    ['A o.. B', 'A aggregation B', 'A dashed line without an arrow'],
    ['A <..> B', 'A dependency B', 'The second end of a two-way arrow'],
    ['A *--> B', 'A composition B', 'The second end of a two-way arrow'],
    ['A <--o B', 'B aggregation A', 'The second end of a two-way arrow'],
    ['A [q] --> B', 'A association B to', 'Qualifiers of associations are left out.'],
    ['A --> [q] B', 'A association B to', 'Qualifiers of associations are left out.'],
    ['A --> B [[http://x]]', 'A association B to', 'Links are left out.'],
  ])('reads %s with a notice', (line, expected, notice) => {
    const { notes } = read('class A', 'class B', line);

    expect(relations('class A', 'class B', line)).toEqual([expected]);
    expect(notes).toEqual([expect.stringContaining(notice)]);
  });

  it('keeps a color after the label as text, and one before it out of the multiplicity', () => {
    const [relation] = model('class A', 'A --> "1" B #line:red;text:red : a #b').relations;

    expect(relation).toMatchObject({ label: 'a #b', multiplicity: { to: '1' } });
  });

  it('takes the ":" right after a color for the start of the label', () => {
    const { model, notes } = read('class A', 'class B', 'A --> B #red: label');

    expect(model.relations[0]?.label).toBe('label');
    expect(notes).toEqual(['Colors and styles of single elements are left out.']);
  });

  it.each([
    ['A --> B #red:label', 'label'],
    ['A --> B #red:label text', 'label text'],
    ['A --> B #back:red;line:blue : label', 'label'],
  ])('ends the color of %s before the label', (line, label) => {
    const { model, notes } = read('class A', 'class B', line);

    expect(model.relations[0]?.label).toBe(label);
    expect(notes).toEqual(['Colors and styles of single elements are left out.']);
  });
});

describe('readClassDiagramPlantUml, relations that are left out', () => {
  it.each([
    [['class A', 'A -[hidden]-> B'], ['A', 'B'], 'Hidden arrows are left out.'],
    [['(A, B) .. C'], ['A', 'B', 'C'], 'Association classes are left out; their classes are kept.'],
    [['C .. (A, B)'], ['C', 'A', 'B'], 'Association classes are left out; their classes are kept.'],
    [['A ()-- B'], ['B'], 'Lollipop interfaces are left out.'],
    [['A --() B'], ['A'], 'Lollipop interfaces are left out.'],
    [['A -() B'], ['A'], 'Lollipop interfaces are left out.'],
  ])('leaves %j out and keeps %j', (lines, kept, notice) => {
    const { model, notes } = read(...lines);

    expect(model.relations).toEqual([]);
    expect(model.classes.map(({ name }) => name)).toEqual(kept);
    expect(notes).toEqual([notice]);
  });
});

describe('readClassDiagramPlantUml, notes', () => {
  const NOTES = 'Notes that belong to no class, and notes on a relation, are left out.';

  it('reads notes of each side, also of a member and over several lines', () => {
    const { classes } = model(
      'class A',
      'class B',
      'note left of A::id : one',
      'note right of A #back:red : two',
      'note top of A #FFAAAA',
      '  three',
      '',
      '  four\\nfive <b>x</b>',
      'end note',
      'note bottom of A',
      '  six : } !x',
      'endnote',
    );

    expect(classes[0]?.notes).toEqual(['one', 'two', 'three\n\nfour\nfive <b>x</b>', 'six : } !x']);
  });

  it('takes the ":" right after a color for the start of the text', () => {
    const { model: diagram, notes } = read('class A', 'note left of A #red: hello');

    expect(diagram.classes[0]?.notes).toEqual(['hello']);
    expect(notes).toEqual(['Colors and styles of single elements are left out.']);
  });

  it('takes a ":" right after a color, without a space, for the start of the text', () => {
    const { classes } = model(
      'class A',
      'note left of A #red:hello',
      'class B',
      'note right of A',
      'x',
      'end note',
    );

    expect(classes.map(({ name, notes }) => [name, notes])).toEqual([
      ['A', ['hello', 'x']],
      ['B', undefined],
    ]);
  });

  it.each(['note on link #red: note that is red', 'note on link #red:hello'])(
    'leaves "%s" out',
    (line) => {
      const { model: diagram, notes } = read('class A', line);

      expect(diagram.classes[0]?.notes).toBeUndefined();
      expect(notes).toEqual(['Colors and styles of single elements are left out.', NOTES]);
    },
  );

  it('gives a note without "of" to the last class', () => {
    const { classes } = model(
      'class A',
      'note left : of A',
      'class B',
      'note right',
      'of B',
      'end note',
    );

    expect(classes.map((c) => c.notes)).toEqual([['of A'], ['of B']]);
  });

  it.each([
    [['note left : x']],
    [['note "x" as N']],
    [['package p {}', 'note left of p : x']],
    [['note as N', 'x', 'end note']],
    [['note "x" as N', 'N .. A']],
    [['note "x" as N', 'A .. N']],
    [['note on link : x']],
    [['note left on link', 'x', 'end note']],
    [['note as N', 'x', 'end note', 'note left : y']],
  ])('leaves %j out', (lines) => {
    const { model, notes } = read(...lines, 'class A');

    expect(model.classes.map((c) => [c.name, c.notes])).toEqual([['A', undefined]]);
    expect(model.relations).toEqual([]);
    expect(notes).toEqual([NOTES]);
  });
});

describe('readClassDiagramPlantUml, qualified names', () => {
  it('makes packages of a.b.C, as namespace a.b does', () => {
    const { packages, classes, relations } = model(
      'class a.b.C<T>',
      'namespace a.b {',
      '  class D',
      '  class x.E',
      '  .Root <|-- D',
      '}',
      'a.b.D --> a.b.C',
      'class "Shown" as a.F',
    );

    expect(packages).toEqual([
      { id: 'a', name: 'a' },
      { id: 'a.b', name: 'b', parent: 'a' },
      { id: 'a.b.x', name: 'x', parent: 'a.b' },
    ]);
    expect(classes.map((c) => [c.name, c.package])).toEqual([
      ['C<T>', 'a.b'],
      ['D', 'a.b'],
      ['E', 'a.b.x'],
      ['Root', undefined],
      ['Shown', 'a'],
    ]);
    expect(relations.map(({ from, to }) => [from, to])).toEqual([
      ['D', 'Root'],
      ['D', 'C'],
    ]);
  });

  it('nests a qualified package in the one around it, unless it starts with a "."', () => {
    const { packages } = model('package a {', 'package b.c {}', 'package .d.e {}', '}');

    expect(packages.map((p) => [p.name, p.parent])).toEqual([
      ['a', undefined],
      ['b', 'a'],
      ['c', 'a.b'],
      ['d', undefined],
      ['e', 'd'],
    ]);
  });

  it('starts a qualified name in the package around it, as namespace does', () => {
    const lines = [
      'namespace a {',
      '  class x.C',
      '  namespace x {',
      '    class E',
      '  }',
      '  class F extends x.D',
      '  F --> x.E',
      '}',
    ];

    expect(model(...lines).packages.map((p) => p.id)).toEqual(['a', 'a.x']);
    expect(placed(...lines)).toEqual([
      ['C', 'a.x'],
      ['E', 'a.x'],
      ['F', 'a'],
      ['D', 'a.x'],
    ]);
    expect(relations(...lines)).toEqual(['F inheritance D', 'F association E to']);
  });

  it.each([
    ['a package', 'package x {}'],
    ['a class', 'class x'],
  ])('starts at the outermost level when the first part is %s there', (_, first) => {
    const { classes } = model(first, 'package a {', '  class x.C', '}');

    expect(classes.find((c) => c.name === 'C')?.package).toBe('x');
  });

  it('takes a package that repeats the name of the one around it for the same', () => {
    const { packages } = model('package a {', 'package a.b {}', '}');

    expect(packages.map((p) => p.id)).toEqual(['a', 'a.b']);
  });

  it('takes a relation of a qualified package inside a package for one that is not read', () => {
    expect(() => read('package a {', 'package b.c {}', 'class D', 'D --> b.c', '}')).toThrow(
      'Relations of a package',
    );
  });

  it('keeps a quoted name of a package whole', () => {
    expect(model('package "a.b" {', '}').packages.map((p) => p.name)).toEqual(['a.b']);
  });

  it('keeps the name whole after "set separator none"', () => {
    expect(placed('set separator none', 'class a.b.C', 'package d.e {}')).toEqual([
      ['a.b.C', undefined],
    ]);
  });

  it('splits at "::" after "set separator ::"', () => {
    expect(placed('set namespaceSeparator ::', 'class a::b.c', 'a::b.c : x')).toEqual([
      ['b.c', 'a'],
    ]);
  });

  it('takes a part of a qualified name for the name of a class too', () => {
    expect(names('class a.util.B', 'util --> a.util.B')).toEqual(['B', 'util']);
  });

  it('takes a relation of a qualified package for one that is not read', () => {
    expect(() => read('class a.b.C', 'a.b --> a.b.C')).toThrow('Relations of a package');
  });
});

describe('readClassDiagramPlantUml, declarations', () => {
  it.each(['-', '+', '#', '~'])('leaves the mark %s before a class out', (mark) => {
    const { model, notes } = read(`${mark}class A`);

    expect(model.classes.map((c) => c.name)).toEqual(['A']);
    expect(notes).toEqual(['The visibility marks of classes are left out.']);
  });

  it.each(['dataclass', 'exception', 'metaclass', 'protocol', 'record', 'stereotype', 'struct'])(
    'reads %s as a class with that stereotype',
    (keyword) => {
      expect(model(`${keyword} A`).classes[0]).toMatchObject({ name: 'A', stereotype: keyword });
    },
  );

  it.each([
    ['class A #red', 'Colors and styles of single elements are left out.'],
    ['class A #back:lightgreen|yellow;line.dashed', 'Colors and styles of single elements are'],
    ['class A ##[dashed]red', 'Colors and styles of single elements are left out.'],
    ['class A [[http://x.y/?a=[1] the tip]]', 'Links are left out.'],
    ['url of A is [[http://x]]', 'Links are left out.'],
    ['class A $one $two', 'Tags are left out.'],
    ['remove A', 'The "remove" and "restore" commands are left out.'],
    ['restore $one', 'The "remove" and "restore" commands are left out.'],
    ['hide A', 'The "hide" commands are left out.'],
    ['scale 1.5', 'The scale is left out.'],
    ['header Page %page%', 'Headers and footers are left out.'],
    ['right footer x', 'Headers and footers are left out.'],
    ['caption a figure', 'Captions are left out.'],
    ['!pragma layout smetana', 'Settings of the preprocessor ("!pragma") are left out.'],
  ])('leaves %s out with a notice', (line, notice) => {
    const { model, notes } = read(line, 'class Z');

    expect(model.classes.at(-1)?.name).toBe('Z');
    expect(model.relations).toEqual([]);
    expect(notes).toEqual([expect.stringContaining(notice)]);
  });

  it.each([
    [['legend', 'component x', 'end legend']],
    [['legend top left', 'x', 'endlegend']],
    [['header', 'x', 'endheader']],
    [['center footer', 'x', 'end footer']],
    [['caption', 'x', 'end caption']],
  ])('leaves the block %j out', (lines) => {
    const { model, notes } = read(...lines, 'class Z');

    expect(model.classes.map((c) => c.name)).toEqual(['Z']);
    expect(notes).toHaveLength(1);
  });

  it('takes header and footer before an arrow or ":" for the names of classes', () => {
    expect(names('class A', 'header --> footer', 'footer : x')).toEqual(['A', 'header', 'footer']);
  });

  it('keeps the classes of "together" where they are', () => {
    const { model, notes } = read(
      'package p {',
      '  together {',
      '    class A',
      '  }',
      '  together {}',
      '  class B',
      '}',
      'together {',
      '  class C',
      '}',
    );

    expect(model.classes.map((c) => [c.name, c.package])).toEqual([
      ['A', 'p'],
      ['B', 'p'],
      ['C', undefined],
    ]);
    expect(notes).toEqual(['The "together" groups are left out; their classes are kept.']);
  });

  it('leaves the stereotype and color of a package out', () => {
    const { model, notes } = read('package p <<Node>> #DDD {', '}');

    expect(model.packages).toEqual([{ id: 'p', name: 'p' }]);
    expect(notes).toEqual([
      'Stereotypes of packages and relations are left out.',
      'Colors and styles of single elements are left out.',
    ]);
  });

  it.each(['--', '..', '==', '__', '-- ids --', '.. a ..', '== b ==', '__ c __'])(
    'leaves the separator %s out and keeps the members',
    (separator) => {
      const { model, notes } = read('class A {', 'x', separator, 'y', '}', `A : ${separator}`);

      expect(model.classes[0]?.attributes.map((a) => a.name)).toEqual(['x', 'y']);
      expect(notes).toEqual(['Separators within classes are left out; their members are kept.']);
    },
  );

  it('reads a member that only starts like a separator', () => {
    expect(model('class A {', '__init__(self)', '}').classes[0]?.methods[0]?.name).toBe('__init__');
  });
});

describe('readClassDiagramPlantUml, line breaks', () => {
  it('keeps the ones written as \\n in names, labels, multiplicities and the title', () => {
    const diagram = model(
      'title a\\nb',
      'package "p\\nq" as p {',
      '  class "c\\nd" as c',
      '}',
      'c "1\\n2" --> c : e\\nf <b>',
    );

    expect(diagram.name).toBe('a\nb');
    expect(diagram.packages[0]?.name).toBe('p\nq');
    expect(diagram.classes[0]?.name).toBe('c\nd');
    expect(diagram.relations[0]).toMatchObject({
      label: 'e\nf <b>',
      multiplicity: { from: '1\n2' },
    });
    expect(parseClassDiagram(serializeClassDiagram(diagram))).toStrictEqual(diagram);
  });
});
