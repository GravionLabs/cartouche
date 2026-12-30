// @vitest-environment jsdom
// Mermaid sanitizes labels with DOMPurify, which needs a document.
import {
  type ClassDiagram,
  classDiagramKind,
  parseClassDiagram,
  renderClassDiagramMermaid,
} from '@gravionlabs/cartouche-uml';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';
import sample from '../../../../docs/examples/order-domain.uml.yaml?raw';

const SPECIAL =
  'a "b" \'c\' <d> & #e; #quot; `f` \\g ~h~ *i* $j$ %% {k} (l) [m]: n | o __init__ _x_';

interface Member {
  memberType: string;
  getDisplayDetails(): { displayText: string };
}

/** What Mermaid reads from the text; it throws when its parser refuses it. */
async function read(text: string) {
  await mermaid.parse(text);
  const { db } = (await mermaid.mermaidAPI.getDiagramFromText(text)) as unknown as {
    db: {
      getAccTitle(): string;
      getAccDescription(): string;
      getClasses(): Map<
        string,
        {
          label: string;
          annotations: string[];
          members: Member[];
          methods: Member[];
        }
      >;
      getRelations(): { id1: string; id2: string; title?: string }[];
      getNamespaces(): Map<string, { label: string }>;
    };
  };
  // Mermaid keeps entity codes in a form of its own until it draws.
  const shown = (value: string) =>
    value.replace(/ﬂ°°(\d+)¶ß/g, (_, code: string) => String.fromCharCode(Number(code)));
  return {
    title: shown(db.getAccTitle()),
    description: shown(db.getAccDescription()),
    classes: [...db.getClasses().values()].map((c) => ({
      label: shown(c.label),
      annotations: c.annotations.map(shown),
      members: [...c.members, ...c.methods].map((m) => [
        m.memberType,
        shown(m.getDisplayDetails().displayText),
      ]),
    })),
    relations: db
      .getRelations()
      .map((r) => ({ from: r.id1, to: r.id2, title: shown(r.title ?? '') })),
    namespaces: [...db.getNamespaces().values()].map((n) => shown(n.label)),
  };
}

describe('renderClassDiagramMermaid', () => {
  it('writes the sample so that Mermaid accepts it', async () => {
    const diagram = parseClassDiagram(sample);
    const result = await read(renderClassDiagramMermaid(diagram));
    expect(result.classes.map((c) => c.label).sort()).toEqual(
      diagram.classes.map((c) => c.name).sort(),
    );
    expect(result.relations).toHaveLength(diagram.relations.length);
    expect(result.namespaces).toEqual(['Domain', 'Application', 'Infrastructure']);
  });

  it('writes an empty diagram, an empty package and an empty class', async () => {
    const text = renderClassDiagramMermaid({
      ...classDiagramKind.create('A'),
      packages: [{ id: 'p', name: 'Empty' }],
      classes: [{ id: 'c', name: 'C', attributes: [], methods: [] }],
    });
    expect(text).toBe(
      'classDiagram\n  accTitle: A\n  accDescr: 1 class in 1 package.\n  class c0["C"]\n',
    );
    await read(text);
    const empty = renderClassDiagramMermaid(classDiagramKind.create('A'));
    expect(empty).toBe(
      'classDiagram\n  accTitle: A\n  accDescr: An empty class diagram.\n  direction TB\n',
    );
    await read(empty);
  });

  it('writes each kind of relation with its arrow and multiplicities', async () => {
    const diagram = twoClasses(
      (
        [
          'association',
          'dependency',
          'inheritance',
          'aggregation',
          'composition',
          'realization',
        ] as const
      ).map((kind) => ({ id: kind, kind, from: 'a', to: 'b' })),
    );
    const text = renderClassDiagramMermaid({
      ...diagram,
      direction: 'left-right',
      relations: [
        ...diagram.relations,
        {
          id: 'm',
          kind: 'composition',
          from: 'a',
          to: 'b',
          multiplicity: { from: '1', to: '0..*' },
        },
      ],
    });
    for (const line of ['--', '..>', '--|>', 'o--', '*--', '..|>']) {
      expect(text).toContain(`c0 ${line} c1\n`);
    }
    expect(text).toContain('c0 "1" *-- "0..*" c1\n');
    expect(text).toContain('  direction LR\n');
    await read(text);
  });

  it('escapes special characters everywhere, and Mermaid shows them', async () => {
    const text = renderClassDiagramMermaid({
      ...classDiagramKind.create('A'),
      packages: [{ id: 'p', name: SPECIAL }],
      classes: [
        {
          id: 'a',
          name: SPECIAL,
          package: 'p',
          stereotype: SPECIAL,
          abstract: true,
          attributes: [{ visibility: '~', name: 'on', type: '(e: Event) => Map<K, V>[]' }],
          methods: [{ visibility: '+', name: SPECIAL, params: SPECIAL, returns: SPECIAL }],
          notes: [`${SPECIAL}\nsecond line`],
        },
      ],
      relations: [
        {
          id: 'r',
          kind: 'association',
          from: 'a',
          to: 'a',
          label: SPECIAL,
          multiplicity: { from: SPECIAL, to: SPECIAL },
        },
      ],
    });
    const { classes, relations, namespaces } = await read(text);
    expect(namespaces).toEqual([SPECIAL]);
    expect(classes[0]?.label).toBe(SPECIAL);
    expect(classes[0]?.annotations).toEqual([`${SPECIAL}, abstract`]);
    expect(classes[0]?.members[0]).toEqual(['attribute', '~on : (e: Event) => Map<K, V>[]']);
    expect(classes[0]?.members[1]?.[0]).toBe('method');
    expect(relations[0]?.title).toBe(SPECIAL);
    expect(text).toContain('second line"');
  });

  it('writes the values of an enumeration as members that Mermaid shows', async () => {
    const text = renderClassDiagramMermaid({
      ...classDiagramKind.create('A'),
      classes: [
        {
          id: 'a',
          name: 'Status',
          stereotype: 'enumeration',
          values: ['OPEN', '+1', '#2', SPECIAL],
          attributes: [],
          methods: [],
        },
      ],
    });
    const { classes } = await read(text);
    expect(classes[0]?.members).toHaveLength(4);
    expect(classes[0]?.members[0]).toEqual(['attribute', 'OPEN']);
  });

  it('marks static members with `$` and abstract methods with `*`, one mark each', async () => {
    const method = { visibility: '+', params: '', returns: '' } as const;
    const text = renderClassDiagramMermaid({
      ...classDiagramKind.create('A'),
      classes: [
        {
          id: 'a',
          name: 'A',
          attributes: [
            { visibility: '-', static: true, name: 'count', type: 'int' },
            { visibility: '-', static: true, name: 'total', type: '' },
          ],
          methods: [
            { ...method, static: true, name: 'make', returns: 'A' },
            { ...method, abstract: true, name: 'run' },
            { ...method, static: true, abstract: true, name: 'both' },
          ],
        },
      ],
    });
    const lines = text.split('\n').map((line) => line.trim());
    expect(lines).toEqual(
      expect.arrayContaining(['-count : int$', '-total$', '+make() A$', '+run()*', '+both()$']),
    );
    await expect(read(text)).resolves.toBeDefined();
  });

  it('writes `_` as a code, so that Mermaid does not read it as Markdown', () => {
    const text = renderClassDiagramMermaid({
      ...classDiagramKind.create('A'),
      classes: [
        {
          id: 'a',
          name: '__init__',
          attributes: [],
          methods: [{ visibility: '+', name: '_x_', params: '', returns: '' }],
          notes: ['_n_'],
        },
      ],
      relations: [{ id: 'r', kind: 'association', from: 'a', to: 'a', label: '_l_' }],
    });
    expect(text).toContain('class c0["#95;#95;init#95;#95;"]');
    expect(text).toContain('+#95;x#95;()');
    expect(text).toContain('note for c0 "#95;n#95;"');
    expect(text).toContain('c0 -- c0 : #95;l#95;');
  });

  it.each(['TB', 'BT', 'LR', 'RL'])(
    'keeps a text with `direction %s` from being read as a statement',
    async (direction) => {
      const value = `direction ${direction}`;
      const text = renderClassDiagramMermaid({
        ...classDiagramKind.create('A'),
        classes: [
          {
            id: 'a',
            name: value,
            attributes: [],
            methods: [{ visibility: '+', name: value, params: '', returns: '' }],
            notes: [`Text ${value} is supported`],
          },
        ],
        relations: [{ id: 'r', kind: 'association', from: 'a', to: 'a', label: value }],
      });
      const { classes, relations } = await read(text);
      expect(classes.map((c) => c.label)).toEqual([value]);
      expect(classes[0]?.members).toEqual([['method', `+${value}()`]]);
      expect(relations.map((r) => r.title)).toEqual([value]);
      expect(text).toContain(`note for c0 "Text direction#32;${direction} is supported"`);
    },
  );

  it('keeps the codes of a member on a line that Mermaid takes for a style', async () => {
    const params = 'rules:Map<string,Rule>';
    const text = renderClassDiagramMermaid({
      ...classDiagramKind.create('A'),
      classes: ['restyle', 'classDef'].map((name) => ({
        id: name,
        name,
        attributes: [],
        methods: [{ visibility: '+', name, params, returns: '' }],
      })),
    });
    const { classes } = await read(text);
    expect(classes.map((c) => c.members[0]?.[1])).toEqual([
      `+restyle(${params})`,
      `+classDef(${params})`,
    ]);
  });

  it('leaves out a relation to an unknown class and ignores an unknown package', async () => {
    const diagram = twoClasses([{ id: 'r', kind: 'association', from: 'a', to: 'gone' }]);
    const text = renderClassDiagramMermaid({
      ...diagram,
      classes: diagram.classes.map((c) => ({ ...c, package: 'gone' })),
    });
    expect(text).toBe(
      'classDiagram\n  accTitle: A\n  accDescr: 2 classes.\n  class c0["A"]\n  class c1["B"]\n',
    );
    expect((await read(text)).classes).toHaveLength(2);
  });

  it('gives Mermaid the name and the text alternative', async () => {
    const value = 'a: b; c #d; <e> direction LR style x:#f; %%{g}';
    const text = renderClassDiagramMermaid({
      ...classDiagramKind.create(`${value}\nname`),
      description: `${value}\r\ndescription:`,
    });
    const { title, description } = await read(text);
    expect(title).toBe(`${value} name`);
    expect(description).toBe(`${value} description: An empty class diagram.`);
  });

  it('writes no title for a name of spaces', async () => {
    const text = renderClassDiagramMermaid(classDiagramKind.create(' '));
    expect(text).not.toContain('accTitle');
    await read(text);
  });

  it('is the content of the Mermaid exporter', async () => {
    const diagram = parseClassDiagram(sample);
    const exporter = classDiagramKind.exporters.find((e) => e.id === 'mermaid');
    expect(await exporter?.export(diagram, { baseName: 'orders' })).toEqual([
      {
        name: 'orders.mmd',
        mediaType: 'text/vnd.mermaid',
        content: renderClassDiagramMermaid(diagram),
      },
    ]);
  });
});

describe('navigable', () => {
  it.each([
    [undefined, '--'],
    ['to', '-->'],
    ['from', '<--'],
    ['both', '<-->'],
  ] as const)('writes %s as %s', async (navigable, arrow) => {
    const text = renderClassDiagramMermaid(
      twoClasses([
        { id: 'r', kind: 'association', from: 'a', to: 'b', ...(navigable && { navigable }) },
      ]),
    );
    expect(text).toContain(`\n  c0 ${arrow} c1\n`);
    expect((await read(text)).relations).toHaveLength(1);
  });

  it('keeps the arrow of another kind', () => {
    const text = renderClassDiagramMermaid(
      twoClasses([{ id: 'r', kind: 'aggregation', from: 'a', to: 'b', navigable: 'to' }]),
    );
    expect(text).toContain('\n  c0 o-- c1\n');
  });
});

function twoClasses(relations: ClassDiagram['relations']): ClassDiagram {
  return {
    ...classDiagramKind.create('A'),
    classes: [
      { id: 'a', name: 'A', attributes: [], methods: [] },
      { id: 'b', name: 'B', attributes: [], methods: [] },
    ],
    relations,
  };
}

describe('bends', () => {
  it('are left out', () => {
    const file = (bends: string) =>
      parseClassDiagram(
        'kind: class-diagram\nversion: 1\nname: A\nclasses: [{ id: a, name: A }, { id: b, name: B }]\n' +
          `relations: [{ id: r, kind: association, from: a, to: b${bends} }]\n`,
      );
    expect(renderClassDiagramMermaid(file(', bends: [{ x: 1, y: 2 }]'))).toBe(
      renderClassDiagramMermaid(file('')),
    );
  });
});
