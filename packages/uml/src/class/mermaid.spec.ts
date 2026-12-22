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

const SPECIAL = 'a "b" \'c\' <d> & #e; #quot; `f` \\g ~h~ *i* $j$ %% {k} (l) [m]: n | o';

interface Member {
  memberType: string;
  getDisplayDetails(): { displayText: string };
}

/** What Mermaid reads from the text; it throws when its parser refuses it. */
async function read(text: string) {
  await mermaid.parse(text);
  const { db } = (await mermaid.mermaidAPI.getDiagramFromText(text)) as unknown as {
    db: {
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
    expect(text).toBe('classDiagram\n  class c0["C"]\n');
    await read(text);
    const empty = renderClassDiagramMermaid(classDiagramKind.create('A'));
    expect(empty).toBe('classDiagram\n  direction TB\n');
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

  it('leaves out a relation to an unknown class and ignores an unknown package', async () => {
    const diagram = twoClasses([{ id: 'r', kind: 'association', from: 'a', to: 'gone' }]);
    const text = renderClassDiagramMermaid({
      ...diagram,
      classes: diagram.classes.map((c) => ({ ...c, package: 'gone' })),
    });
    expect(text).toBe('classDiagram\n  class c0["A"]\n  class c1["B"]\n');
    expect((await read(text)).classes).toHaveLength(2);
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
