// @vitest-environment jsdom
// Mermaid, which checks the inputs, sanitizes labels with DOMPurify, which needs a document.
import { DiagramFormatError, DIRECTIONS } from '@gravionlabs/cartouche-format';
import {
  CLASS_DIAGRAM_KIND,
  CLASS_DIAGRAM_VERSION,
  type ClassDiagram,
  classDiagramKind,
  parseClassDiagram,
  readClassDiagramMermaid,
  NAVIGABILITIES,
  RELATION_KINDS,
  renderClassDiagramMermaid,
  serializeClassDiagram,
  VISIBILITIES,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';
import sample from '../../../../docs/examples/order-domain.uml.yaml?raw';
import { nonEmpty, record, RUNS, text as awkward } from '../testing-arbitraries';

const read = (...lines: string[]) =>
  readClassDiagramMermaid(['classDiagram', ...lines].join('\n'), { name: 'shop' });
/** The same, after Mermaid has taken the input as its own. */
const readValid = async (...lines: string[]) => {
  await mermaid.parse(['classDiagram', ...lines].join('\n'));
  return read(...lines);
};

/** The namespaces of Mermaid's own database, as their ids and the ids of their parents. */
const mermaidNamespaces = async (...lines: string[]) => {
  const text = ['classDiagram', ...lines].join('\n');
  await mermaid.parse(text);
  const { db } = await mermaid.mermaidAPI.getDiagramFromText(text);
  const namespaces = db as unknown as {
    getNamespaces: () => Map<string, { id: string; parent?: string }>;
  };
  return [...namespaces.getNamespaces().values()].map((n) => [n.id, n.parent ?? undefined]);
};

/** The namespaces of Mermaid's own database, as their ids and their labels. */
const mermaidLabels = async (...lines: string[]) => {
  const text = ['classDiagram', ...lines].join('\n');
  await mermaid.parse(text);
  const { db } = await mermaid.mermaidAPI.getDiagramFromText(text);
  const namespaces = db as unknown as {
    getNamespaces: () => Map<string, { id: string; label?: string }>;
  };
  return [...namespaces.getNamespaces().values()].map((n) => [n.id, n.label]);
};

/** What the tests ask of the class diagram that Mermaid has read. */
interface MermaidClasses {
  readonly getClasses: () => Map<string, unknown>;
  readonly getRelations: () => {
    readonly relation: {
      readonly type1: number | 'none';
      readonly type2: number | 'none';
      readonly lineType: number;
    };
  }[];
  readonly relationType: Record<'AGGREGATION' | 'EXTENSION' | 'COMPOSITION', number>;
  readonly lineType: Record<'DOTTED_LINE', number>;
}

describe('readClassDiagramMermaid', () => {
  it('reads classes, members, stereotypes, abstract, namespaces, notes and direction', async () => {
    const { model, notes } = await readValid(
      '  direction LR',
      '  %% a comment',
      '  namespace Domain {',
      '    class Order {',
      '      <<aggregate>>',
      '      -total : Money',
      '      #List~OrderLine~ lines',
      '      ~open',
      '      +add(line: OrderLine) void',
      '      +find(id) List~List~int~~',
      '    }',
      '  }',
      '  class Shape["A shape"]',
      '  <<interface>> Shape',
      '  Shape : +area() float',
      '  class Base',
      '  <<abstract>> Base',
      '  class Square~Side~',
      '  note for Order "first\\nsecond"',
    );

    expect(notes).toEqual([]);
    expect(model).toStrictEqual({
      kind: CLASS_DIAGRAM_KIND,
      version: 1,
      name: 'shop',
      direction: 'left-right',
      packages: [{ id: 'Domain', name: 'Domain' }],
      classes: [
        {
          id: 'Order',
          name: 'Order',
          package: 'Domain',
          stereotype: 'aggregate',
          attributes: [
            { visibility: '-', name: 'total', type: 'Money' },
            { visibility: '#', name: 'lines', type: 'List<OrderLine>' },
            { visibility: '~', name: 'open', type: '' },
          ],
          methods: [
            { visibility: '+', name: 'add', params: 'line: OrderLine', returns: 'void' },
            { visibility: '+', name: 'find', params: 'id', returns: 'List<List<int>>' },
          ],
          notes: ['first\nsecond'],
        },
        {
          id: 'Shape',
          name: 'A shape',
          stereotype: 'interface',
          attributes: [],
          methods: [{ visibility: '+', name: 'area', params: '', returns: 'float' }],
        },
        { id: 'Base', name: 'Base', abstract: true, attributes: [], methods: [] },
        { id: 'Square', name: 'Square<Side>', attributes: [], methods: [] },
      ],
      relations: [],
    });
  });

  it.each([
    ['A --|> B', 'inheritance', 'A', 'B'],
    ['A <|-- B', 'inheritance', 'B', 'A'],
    ['A ..|> B', 'realization', 'A', 'B'],
    ['A <|.. B', 'realization', 'B', 'A'],
    ['A *-- B', 'composition', 'A', 'B'],
    ['A --* B', 'composition', 'B', 'A'],
    ['A o-- B', 'aggregation', 'A', 'B'],
    ['A --o B', 'aggregation', 'B', 'A'],
    ['A ..> B', 'dependency', 'A', 'B'],
    ['A <.. B', 'dependency', 'B', 'A'],
    ['A -- B', 'association', 'A', 'B'],
    ['A--B', 'association', 'A', 'B'],
    ['A --<| B', 'inheritance', 'A', 'B'],
    ['A |>-- B', 'inheritance', 'B', 'A'],
    ['A ..<| B', 'realization', 'A', 'B'],
    ['A |>.. B', 'realization', 'B', 'A'],
    ['A ..< B', 'dependency', 'A', 'B'],
    ['A >.. B', 'dependency', 'B', 'A'],
  ])('reads %s', async (line, kind, from, to) => {
    const { model, notes } = await readValid(line);
    expect(model.relations).toEqual([{ id: `${from}-${to}`, kind, from, to }]);
    expect(notes).toEqual([]);
  });

  it.each([
    ['A --> B', 'to'],
    ['A <-- B', 'from'],
    ['A --< B', 'to'],
    ['A >-- B', 'from'],
    ['A <--> B', 'both'],
    ['A >--> B', 'both'],
  ])('reads %s as navigable %s, in the order written', async (line, navigable) => {
    const { model, notes } = await readValid(line);
    expect(model.relations).toEqual([
      { id: 'A-B', kind: 'association', from: 'A', to: 'B', navigable },
    ]);
    expect(notes).toEqual([]);
  });

  it('keeps the multiplicities at their ends of an arrow that points back', async () => {
    const { model } = await readValid('A "1" <-- "2" B');
    expect(model.relations[0]).toMatchObject({
      from: 'A',
      to: 'B',
      navigable: 'from',
      multiplicity: { from: '1', to: '2' },
    });
  });

  const twoWay = 'Arrows with two ends keep only one of them.';

  it.each([
    ['A <..> B', 'dependency', 'A', 'B', [twoWay]],
    ['A o--o B', 'aggregation', 'A', 'B', [twoWay]],
    ['A <|--|> B', 'inheritance', 'B', 'A', [twoWay]],
    ['A |>--|> B', 'inheritance', 'B', 'A', [twoWay]],
    ['A <|--<| B', 'inheritance', 'B', 'A', [twoWay]],
  ])('reads %s and names what it leaves out', async (line, kind, from, to, expected) => {
    const { model, notes } = await readValid(line);
    expect(model.relations).toEqual([{ id: `${from}-${to}`, kind, from, to }]);
    expect(notes).toHaveLength(expected.length);
    expect(notes).toEqual(expect.arrayContaining(expected));
  });

  it('reads every pair of heads that Mermaid takes', async () => {
    const heads = ['', '<|', '|>', '<', '>', '*', 'o'];
    for (const left of heads) {
      for (const right of heads) {
        for (const line of ['--', '..']) {
          const { model } = await readValid(`A ${left}${line}${right} B`);
          expect(model.relations).toHaveLength(1);
        }
      }
    }
  });

  it.each([
    'Foo --order',
    'Foo--orange',
    'Foo..order',
    'A o--orange',
    'A <|--order',
    'A *..order',
    'A --oB',
    'A --o_x',
    'A --o1',
    'A --o B',
    'A --o"1" B',
    'A --o`B`',
    'A ..o B',
    'A --oé',
  ])('tells the head o from the first letter of a name in %s as Mermaid does', async (line) => {
    const { model } = await readValid(line);
    const diagram = await mermaid.mermaidAPI.getDiagramFromText(`classDiagram\n${line}`);
    const theirs = diagram.db as unknown as MermaidClasses;
    const { relationType, lineType } = theirs;
    expect(model.classes.map((c) => c.name)).toEqual([...theirs.getClasses().keys()]);

    const [relation] = theirs.getRelations();
    const { type1, type2, lineType: drawn } = relation!.relation;
    const heads = [type1, type2];
    const kind = heads.includes(relationType.EXTENSION)
      ? 'inheritance'
      : heads.includes(relationType.COMPOSITION)
        ? 'composition'
        : heads.includes(relationType.AGGREGATION)
          ? 'aggregation'
          : drawn === lineType.DOTTED_LINE
            ? 'dependency'
            : 'association';
    expect(model.relations.map((r) => r.kind)).toEqual([kind]);
  });

  it.each([
    [['A --> B %% c']],
    [['A --> B%% c']],
    [['A <|-- B %% c']],
    [['A "1" --> "2" B %% : c']],
    [['direction LR %% c', 'A -- B']],
    [['A -- B', 'note for A "x" %% c']],
    [['A -- B', 'note for A "x', 'y" %% c']],
    [['A -- B', '<<i>> A %% c']],
  ])('skips the comment at the end of %j', async (lines) => {
    const { model, notes } = await readValid(...lines);
    const bare = read(...lines.map((line) => line.replace(/ ?%%.*/, '')));
    expect({ model, notes }).toStrictEqual(bare);
    expect(model.classes.map((c) => c.name)).toEqual(['A', 'B']);
  });

  it('goes on with the next line after a comment', () => {
    const { model } = read('direction LR %% c', 'A --> B %% c', 'B --> C %% c', 'class D %% c');
    expect(model.direction).toBe('left-right');
    expect(model.classes.map((c) => c.name)).toEqual(['A', 'B', 'C', 'D']);
    expect(model.relations).toHaveLength(2);
  });

  it('keeps %% in labels and members', async () => {
    const { model } = await readValid('A -- B : x %% y', 'A : +z %% w()');
    expect(model.relations[0]?.label).toBe('x %% y');
    expect(model.classes[0]?.methods[0]?.name).toBe('z %% w');
  });

  it('names the directive at the end of a line as a setting', async () => {
    const { model, notes } = await readValid('A -- B %%{init: {', '"theme": "dark" }}%%', 'B -- C');
    expect(model.relations).toHaveLength(2);
    expect(notes).toEqual(['Settings of Mermaid are left out.']);
  });

  it.each([
    ['before the header', '%%{init: {"theme":"dark"}}%% classDiagram\nA --> B : x\nA : +y'],
    ['of two lines before it', '%%{init: {\n"theme":"dark"}}%% classDiagram\nA --> B : x\nA : +y'],
    ['before a statement', 'classDiagram\n%%{wrap}%% A --> B : x\nA : +y'],
    ['of two lines before it', 'classDiagram\n%%{init: {\n}}%% A --> B : x\nA : +y'],
    ['within a statement', 'classDiagram\nA %%{wrap}%% --> %%{wrap}%% B : x\nA : +y'],
    ['after a label and a member', 'classDiagram\nA --> B : x %%{wrap}%%\nA : +y %%{wrap}%%'],
    ['before a member', 'classDiagram\nA --> B : x\nclass A {\n%%{wrap}%% +y\n}'],
    ['of two lines before it', 'classDiagram\nA --> B : x\nclass A {\n%%{init: {\n}}%% +y\n}'],
    ['after the brace', 'classDiagram\nA --> B : x\nclass A { %%{wrap}%%\n+y\n}'],
    ['in a comment', 'classDiagram\n%% c %%{init: {\n}}%%\nA --> B : x\nA : +y'],
  ])('reads on after a directive %s', async (_, text) => {
    await mermaid.parse(text);
    const { model, notes } = readClassDiagramMermaid(text, { name: 'shop' });
    expect(model).toStrictEqual(read('A --> B : x', 'A : +y').model);
    expect(notes).toContain('Settings of Mermaid are left out.');
  });

  it('takes a directive without an end in a comment as text', () => {
    expect(read('%% see %%{init', 'A -- B').model).toStrictEqual(read('A -- B').model);
  });

  it.each(['accTitleX', 'accDescrX', 'accTitle', 'accDescr'])(
    'reads a class with the name %s',
    async (name) => {
      const { model } = await readValid(`${name} --> B`);
      expect(model.classes.map((c) => c.name)).toEqual([name, 'B']);
      expect(model.relations).toHaveLength(1);
    },
  );

  it('takes spaces before the ":" and "{" of the title and the description', async () => {
    const { model } = await readValid('accTitle : T', 'accDescr  { a }', 'class A');
    expect(model).toMatchObject({ name: 'T', description: 'a' });
    expect((await readValid('accDescr : b', 'class A')).model.description).toBe('b');
  });

  it.each(['class A[ "x" ]', 'class A["x" ]', 'class A[ "x"]', 'class A[\t"x"\t]'])(
    'skips the spaces around the label in %j',
    async (line) => {
      const { model } = await readValid(line);
      expect(model.classes.map((c) => c.name)).toEqual(['x']);
    },
  );

  it('skips the spaces around the label of a namespace', async () => {
    const { model } = await readValid('namespace N[ "x" ] {', 'class A', '}');
    expect(model.packages.map((p) => p.name)).toEqual(['x']);
  });

  it('names "hide empty members box" as a setting', async () => {
    const { model, notes } = await readValid('hide empty members box', 'class A');
    expect(model.classes.map((c) => c.name)).toEqual(['A']);
    expect(notes).toEqual(['Settings of Mermaid are left out.']);
  });

  it('still reads a class with the name hide', async () => {
    const { model } = await readValid('hide -- B');
    expect(model.classes.map((c) => c.name)).toEqual(['hide', 'B']);
  });

  it('keeps labels, and each multiplicity at its class', async () => {
    const { model } = await readValid('Line "0..*" --* "1" Order : belongs to');
    expect(model.relations[0]).toMatchObject({
      from: 'Order',
      to: 'Line',
      label: 'belongs to',
      multiplicity: { from: '1', to: '0..*' },
    });
  });

  it('names what it leaves out, once per kind of thing', async () => {
    const { model, notes } = await readValid(
      'class A {',
      '  +int total*',
      '}',
      'A --> B',
      'B --> A',
      'style A fill:#f9f',
      'classDef red fill:#f00',
      'cssClass "A" red',
      'link A "https://example.com" "a"',
      'click B href "https://example.com"',
      'callback A "f" "tip"',
      'click A call f()',
      'note "about all"',
    );
    expect(notes).toEqual([
      'Styles are left out.',
      'Links are left out.',
      'Callbacks are left out.',
      'Notes that belong to no class are left out.',
      'The abstract marks (*) of attributes are left out.',
    ]);
    expect(model.classes[0]?.attributes).toEqual([{ visibility: '+', name: 'total', type: 'int' }]);
  });

  it.each([
    ['+run()*', { abstract: true }, ''],
    ['+run()$', { static: true }, ''],
    ['+run()* A', { abstract: true }, 'A'],
    ['+run() A$', { static: true }, 'A'],
    ['+run() : A*', { abstract: true }, 'A'],
    ['+run()$* A', { static: true, abstract: true }, 'A'],
    ['+run()*$', { static: true, abstract: true }, ''],
    ['+run() A*$', { static: true, abstract: true }, 'A'],
    ['+run()$ A*', { static: true, abstract: true }, 'A'],
  ])('keeps the marks of the method %s', async (line, marks, returns) => {
    const { model, notes } = await readValid('class A {', line, '}');
    expect(model.classes[0]?.methods).toEqual([
      { visibility: '+', name: 'run', params: '', returns, ...marks },
    ]);
    expect(notes).toEqual([]);
  });

  it('keeps the mark of a static attribute, also in the form `Name : member`', async () => {
    const { model, notes } = await readValid('class A {', '+count$', '}', 'A : -int total$');
    expect(model.classes[0]?.attributes).toEqual([
      { visibility: '+', static: true, name: 'count', type: '' },
      { visibility: '-', static: true, name: 'total', type: 'int' },
    ]);
    expect(notes).toEqual([]);
  });

  it('reads a member of an enumeration with `$` as a static attribute, not a value', async () => {
    const { model } = await readValid('class A {', '<<enumeration>>', 'OPEN', 'count$', '}');
    expect(model.classes[0]?.values).toEqual(['OPEN']);
    expect(model.classes[0]?.attributes).toEqual([
      { visibility: '+', static: true, name: 'count', type: '' },
    ]);
  });

  it('takes the title, the description, a frontmatter and a directive', () => {
    const { model } = readClassDiagramMermaid(
      '---\ntitle: "Shop"\n---\n%%{init: {\n "theme": "dark" }}%%\nclassDiagram\n accDescr {\n  Two\n  lines\n }\n class A',
    );
    expect(model).toMatchObject({ name: 'Shop', description: 'Two\nlines' });
  });

  it.each([
    ['+int count = 0', 'count', 'int = 0'],
    ['+String name = "x"', 'name', 'String = "x"'],
    ['+String url = "http://a"', 'url', 'String = "http://a"'],
    ['+List~int~ all = []', 'all', 'List<int> = []'],
    ['+count: int = 0', 'count', 'int = 0'],
    ['+count = 0', 'count = 0', ''],
  ])('keeps the default value of %j', async (line, name, type) => {
    const { model } = await readValid('class A {', line, '}');
    expect(model.classes[0]?.attributes).toEqual([{ visibility: '+', name, type }]);
  });

  it.each([[['class A~T~["Lab"]']], [['class A~T~', 'class A["Lab"]']]])(
    'keeps the generic type of a class with a label in %j',
    async (lines) => {
      const { model } = await readValid(...lines);
      expect(model.classes[0]?.name).toBe('Lab<T>');
    },
  );

  it.each([
    [['namespace N{ class A }'], ['N'], 0],
    [['namespace N { class A["A"] }'], ['N'], 0],
    [['namespace N{ class A', '}'], ['N'], 0],
    [['namespace N{', 'class A }'], ['N'], 0],
    [['namespace N{ class A { +x } }'], ['N'], 1],
    [['namespace N{ class A {', '+x', '} }'], ['N'], 1],
    [['namespace N{ class A {', '+x }', '}'], ['N'], 1],
    [['namespace N{ namespace M { class A } }'], ['N', 'M'], 0],
  ])('reads the class statement after the brace in %j', async (lines, packages, members) => {
    const { model } = await readValid(...lines, 'class B');
    expect(model.packages.map((p) => p.name)).toEqual(packages);
    const innermost = model.packages.at(-1)?.id;
    expect(model.classes.map((c) => [c.name, c.package, c.attributes.length])).toEqual([
      ['A', innermost, members],
      ['B', undefined, 0],
    ]);
  });

  it('reads namespaces in namespaces as packages with a parent and their own short name', async () => {
    const { model, notes } = await readValid(
      'namespace Outer {',
      '  namespace Inner {',
      '    class A',
      '  }',
      '  namespace B.C {',
      '    class B',
      '  }',
      '}',
      'namespace Top {',
      '  class C',
      '}',
    );
    expect(notes).toEqual([]);
    const named = (name: string) => model.packages.find((p) => p.name === name);
    const outer = named('Outer');
    const inner = named('Inner');
    const b = named('B');
    const c = named('C');
    const top = named('Top');
    expect(outer?.parent).toBeUndefined();
    expect(inner).toMatchObject({ parent: outer?.id });
    // `B.C` in `Outer` is the packages B and C, as Mermaid makes them.
    expect(b).toMatchObject({ parent: outer?.id });
    expect(c).toMatchObject({ parent: b?.id });
    expect(top?.parent).toBeUndefined();
    const packageOf = (name: string) => model.classes.find((c) => c.name === name)?.package;
    expect([packageOf('A'), packageOf('B'), packageOf('C')]).toEqual([inner?.id, c?.id, top?.id]);
  });

  it.each([
    [
      'a top-level dotted name',
      ['namespace A.B.C {', '  class X', '}'],
      [
        ['A', undefined],
        ['A.B', 'A'],
        ['A.B.C', 'A.B'],
      ],
    ],
    [
      'a dotted name again, nested in its first part',
      [
        'namespace A.B {',
        '  class X',
        '}',
        'namespace A {',
        '  namespace B {',
        '    class Y',
        '  }',
        '}',
      ],
      [
        ['A', undefined],
        ['A.B', 'A'],
      ],
    ],
    [
      'a namespace after a dotted name of its first part',
      ['namespace A.B {', '  class X', '}', 'namespace A {', '  class Y', '}'],
      [
        ['A', undefined],
        ['A.B', 'A'],
      ],
    ],
    [
      'a dotted name in a namespace',
      ['namespace Outer {', '  namespace B.C {', '    class X', '  }', '}'],
      [
        ['Outer', undefined],
        ['Outer.B', 'Outer'],
        ['Outer.B.C', 'Outer.B'],
      ],
    ],
  ])('reads %s as the packages Mermaid makes', async (_, lines, expected) => {
    const { model } = await readValid(...lines);
    const ours = model.packages.map((p) => [p.id, p.parent]);
    expect(ours).toEqual(expected);
    expect(await mermaidNamespaces(...lines)).toEqual(expected);
  });

  it('reads a label of a dotted name as the name of its last part', async () => {
    const { model } = await readValid('namespace A.B ["Bee"] {', '  class X', '}');
    expect(model.packages.map((p) => [p.name, p.parent])).toEqual([
      ['A', undefined],
      ['Bee', model.packages[0]?.id],
    ]);
  });

  it.each([
    ['a dotted name nested too deeply', `namespace ${Array(25).fill('x').join('.')} {`],
    [
      'a dotted name with a part that makes the names too long',
      `namespace ${'a'.repeat(990)}.${'b'.repeat(10)} {`,
    ],
  ])('rejects %s', (_, line) => {
    expect(() => read(line, 'class X', '}')).toThrow(DiagramFormatError);
  });

  it.each([
    [
      'a label of a namespace that a dotted name made',
      ['namespace A.B {', '  class X', '}', 'namespace A ["Layer A"] {', '  class Y', '}'],
      [
        ['A', 'Layer A'],
        ['A.B', 'B'],
      ],
    ],
    [
      'a label of a nested namespace that a dotted name made',
      [
        'namespace A.B {',
        '  class X',
        '}',
        'namespace A {',
        '  namespace B ["Bee"] {',
        '    class Y',
        '  }',
        '}',
      ],
      [
        ['A', 'A'],
        ['A.B', 'Bee'],
      ],
    ],
    [
      'a namespace without a label after a labelled one, which keeps the label',
      ['namespace A ["Layer A"] {', '  class X', '}', 'namespace A {', '  class Y', '}'],
      [['A', 'Layer A']],
    ],
  ])('names the packages as Mermaid does for %s', async (_, lines, expected) => {
    const { model } = await readValid(...lines);
    expect(model.packages.map((p) => [p.id, p.name])).toEqual(expected);
    expect(await mermaidLabels(...lines)).toEqual(expected);
  });

  it('reads repeated namespaces at different depths as different packages', async () => {
    const { model } = await readValid(
      'namespace A {',
      '  namespace X {',
      '    class One',
      '  }',
      '}',
      'namespace X {',
      '  class Two',
      '}',
    );
    const [outer, inner, top] = model.packages;
    expect(model.packages.map((p) => p.name)).toEqual(['A', 'X', 'X']);
    expect(inner).toMatchObject({ parent: outer?.id });
    expect(top?.parent).toBeUndefined();
    expect(model.classes.map((c) => c.package)).toEqual([inner?.id, top?.id]);
  });

  it.each([
    ['%%{init: {"theme": "dark"}}%%\nclassDiagram'],
    ['---\nconfig:\n  theme: forest\n---\nclassDiagram'],
    ['classDiagram\n%%{init: {\n"theme": "dark" }}%%'],
    ['classDiagram\nclass A {\n%%{wrap}%%\n}'],
  ])('names the settings it leaves out in %j', (input) => {
    expect(readClassDiagramMermaid(input).notes).toEqual(['Settings of Mermaid are left out.']);
  });

  it('has nothing to say about a frontmatter with only a title', () => {
    expect(readClassDiagramMermaid('---\ntitle: A\n---\nclassDiagram').notes).toEqual([]);
  });

  it('gives every element an id of its own', () => {
    const { model } = read('namespace A {', 'class A', '}', 'A -- A', 'A -- A');
    expect(model.packages[0]?.id).toBe('A');
    expect(model.classes[0]?.id).toBe('A-2');
    expect(model.relations.map((r) => r.id)).toEqual(['A-2-A-2', 'A-2-A-2-2']);
  });

  it.each([
    ['gantt', 1, 1],
    ['', 1, 1],
    ['classDiagram\n  class A {\n  +a', 3, 5],
    ['classDiagram\n  A -> B', 2, 3],
    ['classDiagram\n  A "1 -- B', 2, 5],
    ['classDiagram\n}', 2, 1],
    ['classDiagram\n  note for A "open', 2, 14],
    ['classDiagram\n  class A {\n    +f(\n  }', 3, 5],
    ['classDiagram\n  direction up', 2, 3],
    ['classDiagram\n  direction LR up', 2, 16],
    ['classDiagram\n  A -- B % c', 2, 10],
    ['classDiagram\n  A -- B %%{init', 2, 1],
    ['classDiagram\n%%{wrap}%% A -- B C', 2, 19],
    ['classDiagram\n%%{init: {\n}}%% A -- B C', 3, 13],
    ['classDiagram\naccDescr { a } A --> B', 2, 16],
    ['classDiagram\naccDescr {\n a\n } A --> B', 4, 4],
  ])('names line and column of the error in %j', (input, line, column) => {
    const error = thrownBy(input);
    expect(error).toBeInstanceOf(DiagramFormatError);
    expect((error as DiagramFormatError).range).toMatchObject({ line, column });
  });

  it('is the importer of the kind', async () => {
    const [importer] = classDiagramKind.importers!;
    expect(importer?.filePatterns).toEqual(['*.mmd', '*.mermaid']);
    const { model } = await importer!.import([{ name: 'a.mmd', content: 'classDiagram' }]);
    expect(model.name).toBe('a');
  });

  it('reads the sample as it was written', () => {
    const original = parseClassDiagram(sample);
    const { model, notes } = readClassDiagramMermaid(renderClassDiagramMermaid(original));
    expect(notes).toEqual([]);
    expect(model.classes).toHaveLength(original.classes.length);
    expect(model.relations).toHaveLength(original.relations.length);
  });
});

/** Text as Mermaid can hold it: on one line, without space around it. */
const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim();
const value = fc
  .oneof(nonEmpty, fc.constantFrom('a "b" <c> #35; ~d~ *e* $f$ %% {g} (h) : i', 'a = b : c'))
  .map(oneLine)
  .filter((v) => v !== '');
const optional = fc.oneof(fc.constant(''), value);
const visibility = fc.constantFrom(...VISIBILITIES);
const some = <T>(item: fc.Arbitrary<T>, minLength = 0) =>
  fc.array(item, { minLength, maxLength: 3 });

const plainClass = record(
  {
    name: value,
    stereotype: value.filter((v) => !/(^|,)\s*abstract$/i.test(v)),
    abstract: fc.constant(true),
    attributes: some(
      record({ visibility, static: fc.constant(true), name: value, type: optional }, [
        'visibility',
        'name',
        'type',
      ]),
    ),
    // Mermaid takes one mark per member: a method with both is only for the file.
    methods: some(
      fc
        .tuple(
          record({ visibility, name: value, params: optional, returns: optional }, [
            'visibility',
            'name',
            'params',
            'returns',
          ]),
          fc.constantFrom({}, { static: true }, { abstract: true }),
        )
        .map(([method, mark]) => ({ ...method, ...mark })),
    ),
    notes: some(
      value.filter((v) => !/\\n|<br\s?\/?>/i.test(v)),
      1,
    ),
  },
  ['name', 'attributes', 'methods'],
);

/** Only the values of an enumeration are read back as values. */
const classValue = fc.oneof(
  plainClass,
  fc
    .tuple(plainClass, fc.constantFrom('enumeration', 'enum'), some(value, 1))
    .map(([c, stereotype, values]) => ({ ...c, stereotype, values })),
);

/**
 * Any diagram that Mermaid can express: no package without classes, no relation to a class that is
 * not there. Classes stand in the order of the writer, those of packages first.
 */
const diagrams: fc.Arbitrary<ClassDiagram> = fc
  .tuple(
    some(record({ name: value, classes: some(classValue, 1) }, ['name', 'classes'])),
    some(classValue),
  )
  .chain(([groups, loose]) => {
    const classes = [
      ...groups.flatMap((g, i) => g.classes.map((c) => ({ ...c, package: `p${i}` }))),
      ...loose,
    ].map((c, i) => ({ ...c, id: `c${i}` }));
    // Without classes there are no relations.
    const end = fc.constantFrom(...(classes.length > 0 ? classes.map((c) => c.id) : ['']));
    const relation = record(
      {
        kind: fc.constantFrom(...RELATION_KINDS),
        from: end,
        to: end,
        navigable: fc.constantFrom(...NAVIGABILITIES),
        label: value,
        multiplicity: record({ from: value, to: value }, []).filter(
          (m) => Object.keys(m).length > 0,
        ),
      },
      ['kind', 'from', 'to'],
    ).map(({ navigable, ...r }) =>
      // Mermaid has no arrowhead for another kind.
      r.kind === 'association' && navigable ? { ...r, navigable } : r,
    );
    return record(
      {
        kind: fc.constant(CLASS_DIAGRAM_KIND),
        version: fc.constant(CLASS_DIAGRAM_VERSION),
        name: value,
        description: value,
        direction: fc.constantFrom(...DIRECTIONS),
        packages: fc.constant(groups.map((g, i) => ({ id: `p${i}`, name: g.name }))),
        classes: fc.constant(classes),
        relations:
          classes.length === 0
            ? fc.constant([])
            : some(relation).map((all) => all.map((r, i) => ({ ...r, id: `r${i}` }))),
      },
      ['kind', 'version', 'name', 'packages', 'classes', 'relations'],
    );
  })
  // An empty diagram is written with `direction TB` whether it says so or not.
  .filter((d) => d.classes.length > 0 || d.direction !== 'top-bottom');

/** Packages in one another, each with a class of its own, so that none is left out as empty. */
const nestedPackages: fc.Arbitrary<ClassDiagram> = fc
  .array(fc.option(fc.nat(), { nil: undefined }), { minLength: 1, maxLength: 8 })
  .map((parents) => {
    const packages = parents.map((parent, i) => ({
      id: `p${i}`,
      name: `N${i}`,
      ...(parent !== undefined && i > 0 && { parent: `p${parent % i}` }),
    }));
    const classes = packages.map((p, i) => ({
      id: `c${i}`,
      name: `C${i}`,
      package: p.id,
      attributes: [],
      methods: [],
    }));
    return {
      kind: CLASS_DIAGRAM_KIND,
      version: CLASS_DIAGRAM_VERSION,
      name: 'shop',
      packages,
      classes,
      relations: [],
    };
  });

/** Which package each package lies in and which package each class is in, by their names. */
function placement({ packages, classes }: ClassDiagram) {
  const nameOf = new Map(packages.map((p) => [p.id, p.name]));
  return {
    packages: packages
      .map((p) => JSON.stringify([p.name, p.parent === undefined ? null : nameOf.get(p.parent)]))
      .sort(),
    classes: classes
      .map((c) => JSON.stringify([c.name, c.package === undefined ? null : nameOf.get(c.package)]))
      .sort(),
  };
}

/** The model with ids that say only which element is meant: its place in its list. */
function withoutIds({ packages, classes, relations, ...rest }: ClassDiagram) {
  const packageAt = new Map(packages.map((p, i) => [p.id, `${i}`]));
  const classAt = new Map(classes.map((c, i) => [c.id, `${i}`]));
  return {
    ...rest,
    packages: packages.map((p, i) => ({ ...p, id: `${i}` })),
    classes: classes.map((c, i) => ({
      ...c,
      id: `${i}`,
      ...(c.package !== undefined && { package: packageAt.get(c.package) }),
    })),
    relations: relations.map((r, i) => ({
      ...r,
      id: `${i}`,
      from: classAt.get(r.from),
      to: classAt.get(r.to),
    })),
  };
}

/** So many empty namespaces, one after the other. */
function namespaces(count: number): string {
  return Array.from({ length: count }, (_, i) => `namespace x${i} {\n}\n`).join('');
}

/** What reading throws; nothing when it gives a model. */
function thrownBy(input: string): unknown {
  try {
    readClassDiagramMermaid(input);
    return undefined;
  } catch (error) {
    return error;
  }
}

describe('Mermaid, property-based', () => {
  it('reads back what the writer wrote', () => {
    fc.assert(
      fc.property(diagrams, (diagram) => {
        const { model, notes } = readClassDiagramMermaid(renderClassDiagramMermaid(diagram));
        expect(withoutIds(model)).toStrictEqual(withoutIds(diagram));
        expect(notes).toEqual([]);
      }),
      RUNS,
    );
  });

  it('keeps the nesting of packages and the short names when the writer wrote them', () => {
    fc.assert(
      fc.property(nestedPackages, (diagram) => {
        const { model, notes } = readClassDiagramMermaid(renderClassDiagramMermaid(diagram));
        expect(notes).toEqual([]);
        expect(placement(model)).toStrictEqual(placement(diagram));
      }),
      RUNS,
    );
  });

  const piece = fc.oneof(
    fc.constantFrom(
      'class ',
      'namespace ',
      'note ',
      'for ',
      '{',
      '}',
      '\n',
      ' ',
      '"',
      '~',
      '<<',
      '>>',
      ':',
      '(',
      ')',
      '--',
      '..',
      '<|',
      '|>',
      '<',
      '>',
      '*',
      'o',
      '$',
      'A',
      'B',
      '[',
      ']',
      '`',
      '%%',
      '---',
      ':::',
      'accDescr',
      'click ',
      'style ',
      'direction ',
      '#35;',
      ',',
    ),
    awkward,
  );

  it('gives a model that can be saved, or a format error with a position, for any text', () => {
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 30 }), fc.boolean(), (parts, headed) => {
        const input = (headed ? 'classDiagram\n' : '') + parts.join('');
        const error = thrownBy(input);
        const model = error === undefined ? readClassDiagramMermaid(input).model : undefined;
        expect(
          error === undefined ||
            (error instanceof DiagramFormatError && (error.range?.line ?? 0) > 0),
        ).toBe(true);
        expect(model && parseClassDiagram(serializeClassDiagram(model))).toStrictEqual(model);
      }),
      { numRuns: 2000 },
    );
  });

  it.each([
    ['spaces', ' '.repeat(200_000) + 'x'],
    ['generics', `class A${'~a'.repeat(100_000)}`],
    ['a long name', `${'a.'.repeat(100_000)} -- B`],
    ['members', `class A {\n${'+a b c~d~ *$\n'.repeat(30_000)}}`],
    ['open parentheses', `A : ${'('.repeat(200_000)}`],
    ['an open note', `note for A "${'\n'.repeat(100_000)}`],
    ['one relation again and again', 'A -- B\n'.repeat(30_000)],
    ['classifiers', `A : ${'*'.repeat(200_000)}x`],
    ['comments', 'A -- B %% c\n'.repeat(30_000)],
    ['directives', '%%{a}%% '.repeat(30_000)],
    ['directives without an end in comments', '%% %%{a\n'.repeat(30_000)],
    ['spaces in a label', `class A[${' '.repeat(200_000)}`],
    ['annotations', `class A ${'<<'.repeat(100_000)}`],
    [
      'namespaces in one with a long name',
      `namespace ${'a'.repeat(17_000)} {\n${namespaces(4000)}}`,
    ],
    [
      'namespaces in one with a name at the limit',
      `namespace ${'a'.repeat(990)} {\n${namespaces(20_000)}}`,
    ],
  ])('takes no longer than linear for %s', (_, body) => {
    const start = Date.now();
    const error = thrownBy(`classDiagram\n${body}`);
    expect(error === undefined || error instanceof DiagramFormatError).toBe(true);
    expect(Date.now() - start).toBeLessThan(2000);
  });
});
