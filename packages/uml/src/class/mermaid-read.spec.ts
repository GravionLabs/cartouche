// @vitest-environment jsdom
// Mermaid, which checks the inputs, sanitizes labels with DOMPurify, which needs a document.
import { DiagramFormatError } from '@gravionlabs/cartouche-format';
import {
  CLASS_DIAGRAM_KIND,
  classDiagramKind,
  parseClassDiagram,
  readClassDiagramMermaid,
  renderClassDiagramMermaid,
  serializeClassDiagram,
} from '@gravionlabs/cartouche-uml';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';
import sample from '../../../../docs/examples/order-domain.uml.yaml?raw';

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

/** What reading throws; nothing when it gives a model. */
function thrownBy(input: string): unknown {
  try {
    readClassDiagramMermaid(input);
    return undefined;
  } catch (error) {
    return error;
  }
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

  /** Statements in one another, each with a dotted name of so many parts. */
  const nestedDotted = (...counts: number[]) => [
    ...counts.map((parts) => `namespace ${Array(parts).fill('x').join('.')} {`),
    'class X',
    ...counts.map(() => '}'),
  ];

  it('counts every part of dotted names in one another as a level', async () => {
    const { model } = await readValid(...nestedDotted(...Array<number>(10).fill(2)));
    expect(model.packages).toHaveLength(20);
    expect(readClassDiagramMermaid(renderClassDiagramMermaid(model)).model.packages).toHaveLength(
      20,
    );
  });

  it.each([
    ['one level too many', [...Array<number>(10).fill(2), 1], 12],
    ['a dotted name that goes over the limit', [19, 2], 3],
    ['many long dotted names', Array.from({ length: 20 }, (_, i) => 20 - i), 3],
  ])('rejects dotted names in one another with %s', (_, counts, line) => {
    const error = thrownBy(['classDiagram', ...nestedDotted(...counts)].join('\n'));
    expect(error).toBeInstanceOf(DiagramFormatError);
    expect(error).toMatchObject({
      message: expect.stringContaining('nested too deeply'),
      range: { line },
    });
  });

  it.each([
    [
      'A..B',
      [
        ['A', 'A', undefined],
        ['A.', '.', 'A'],
        ['A..B', 'B', 'A.'],
      ],
    ],
    [
      'A.',
      [
        ['A', 'A', undefined],
        ['A.', '.', 'A'],
      ],
    ],
    [
      '.A',
      [
        ['.', '.', undefined],
        ['.A', 'A', '.'],
      ],
    ],
    [
      '.',
      [
        ['.', '.', undefined],
        ['.-2', '.', '.'],
      ],
    ],
    [
      'A. ',
      [
        ['A', 'A', undefined],
        ['A. ', '.', 'A'],
      ],
    ],
  ])(
    'names the empty parts of the namespace `%s`, so that it can be saved',
    async (name, expected) => {
      const { model } = await readValid(`namespace \`${name}\` {`, 'class X', '}');
      expect(model.packages.map((p) => [p.id, p.name, p.parent])).toEqual(expected);
      expect(parseClassDiagram(serializeClassDiagram(model))).toStrictEqual(model);
    },
  );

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
