// @vitest-environment jsdom
// Mermaid sanitizes labels with DOMPurify, which needs a document.
import {
  type ComponentDiagram,
  type ComponentElement,
  type ComponentRelation,
  componentDiagramKind,
  parseComponentDiagram,
  renderComponentDiagramMermaid,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';
import { RUNS, text as anyText } from '../testing-arbitraries';
import { diagrams } from './arbitraries';

const SPECIAL =
  'a "b" \'c\' <d> & #e; #quot; `f` \\g ~h~ *i* $j$ %% {k} (l) [m]: n; o | p / q __init__ _x_';

/** What Mermaid reads from the text; it throws when its parser refuses it. */
async function read(source: string) {
  await mermaid.parse(source);
  const { db } = (await mermaid.mermaidAPI.getDiagramFromText(source)) as unknown as {
    db: {
      getAccTitle(): string;
      getDirection(): string;
      getData(): {
        nodes: {
          id: string;
          label?: string;
          shape?: string;
          isGroup?: boolean;
          parentId?: string;
        }[];
        edges: {
          start: string;
          end: string;
          label?: string;
          pattern?: string;
          arrowTypeEnd?: string;
        }[];
      };
    };
  };
  // Mermaid keeps entity codes in a form of its own until it draws.
  const shown = (value: string) =>
    value.replace(/ﬂ°°(\d+)¶ß/g, (_, code: string) => String.fromCharCode(Number(code)));
  const { nodes, edges } = db.getData();
  return {
    title: shown(db.getAccTitle()),
    direction: db.getDirection(),
    nodes: new Map(
      nodes.map((n) => [
        n.id,
        { label: shown(n.label ?? ''), shape: n.shape, group: n.isGroup, parent: n.parentId },
      ]),
    ),
    edges: edges.map((e) => ({
      from: e.start,
      to: e.end,
      label: shown(e.label ?? ''),
      pattern: e.pattern,
      head: e.arrowTypeEnd,
    })),
  };
}

function diagram(
  elements: ComponentElement[],
  relations: ComponentRelation[] = [],
): ComponentDiagram {
  return { ...componentDiagramKind.create('A'), elements, relations };
}

const sample = parseComponentDiagram(`kind: component-diagram
version: 1
name: Shop
direction: left-right
elements:
  - id: backend
    type: package
    name: Backend
  - id: orders
    name: Orders
    stereotype: service
    parent: backend
  - id: cart
    name: Cart
    parent: orders
  - id: store
    name: Order store
    stereotype: database
    parent: backend
  - id: payments
    type: interface
    name: Payments
  - id: provider
    name: Payment provider
  - id: empty
    type: package
    name: Later
relations:
  - id: pays
    kind: requires
    from: orders
    to: payments
  - id: offers
    kind: provides
    from: provider
    to: payments
  - id: saves
    kind: depends-on
    from: orders
    to: store
    label: saves orders
  - id: uses
    kind: depends-on
    from: cart
    to: store
`);

describe('renderComponentDiagramMermaid', () => {
  it('writes a flowchart with blocks, boxes, circles and the lines of the relations', async () => {
    const written = renderComponentDiagramMermaid(sample);
    expect(written.replace(/^ {2}accDescr: .*\n/m, '')).toBe(`flowchart LR
  accTitle: Shop
  subgraph n0["Backend"]
    subgraph n1["«service»<br/>Orders"]
      n2["Cart"]
    end
    n3["«database»<br/>Order store"]
  end
  n4(("Payments"))
  n5["Payment provider"]
  subgraph n6["Later"]
  end
  n1 -->|"requires"| n4
  n5 ---|"provides"| n4
  n1 -.->|"saves orders"| n3
  n2 -.-> n3
`);
    const { direction, nodes, edges } = await read(written);
    expect(direction).toBe('LR');
    expect(nodes.get('n0')).toMatchObject({ group: true, label: 'Backend' });
    expect(nodes.get('n1')).toMatchObject({ group: true, parent: 'n0' });
    expect(nodes.get('n2')).toMatchObject({ group: false, parent: 'n1' });
    expect(nodes.get('n4')).toMatchObject({ shape: 'circle', label: 'Payments' });
    expect(edges.map((e) => [e.pattern, e.head, e.label])).toEqual([
      ['normal', 'arrow_point', 'requires'],
      ['normal', 'none', 'provides'],
      ['dotted', 'arrow_point', 'saves orders'],
      ['dotted', 'arrow_point', ''],
    ]);
  });

  it('writes an empty diagram, top to bottom', async () => {
    const written = renderComponentDiagramMermaid(componentDiagramKind.create('A'));
    expect(written).toBe('flowchart TB\n  accTitle: A\n  accDescr: An empty component diagram.\n');
    await read(written);
  });

  it('gives provides and requires their label, or else the name of the kind', () => {
    const written = renderComponentDiagramMermaid(
      diagram(
        [
          { id: 'c', type: 'component', name: 'C' },
          { id: 'i', type: 'interface', name: 'I' },
        ],
        [
          { id: '1', kind: 'provides', from: 'c', to: 'i', label: 'REST' },
          { id: '2', kind: 'requires', from: 'c', to: 'i', label: 'gRPC' },
          { id: '3', kind: 'requires', from: 'c', to: 'i', label: '  ' },
        ],
      ),
    );
    expect(written).toContain('n0 ---|"REST"| n1\n');
    expect(written).toContain('n0 -->|"gRPC"| n1\n');
    expect(written).toContain('n0 -->|"requires"| n1\n');
  });

  it('names what a flowchart cannot show in comments', async () => {
    const written = renderComponentDiagramMermaid(
      diagram(
        [
          { id: 'p', type: 'package', name: 'P', description: 'first\nstep' },
          { id: 'o', type: 'component', name: 'O', parent: 'p' },
          { id: 'c', type: 'component', name: 'C', parent: 'o' },
        ],
        [
          { id: 'up', kind: 'depends-on', from: 'c', to: 'p', label: 'l' },
          { id: 'down', kind: 'depends-on', from: 'o', to: 'c' },
          { id: 'self', kind: 'depends-on', from: 'o', to: 'o' },
          { id: 'lost', kind: 'requires', from: 'c', to: 'gone' },
          { id: 'leaf', kind: 'depends-on', from: 'c', to: 'c' },
        ],
      ),
    );
    expect(written).toContain('%% not shown: description of P: first step\n');
    expect(written).toContain(
      '%% not shown: depends-on relation up from C to P with l, one of its ends lies in the other\n',
    );
    expect(written).toContain(
      '%% not shown: depends-on relation down from O to C, one of its ends lies in the other\n',
    );
    expect(written).toContain(
      '%% not shown: requires relation lost from C to gone (unknown), an element it names does not exist\n',
    );
    const { edges } = await read(written);
    expect(edges.map(({ from, to }) => [from, to])).toEqual([
      ['n1', 'n1'],
      ['n2', 'n2'],
    ]);
  });

  it('writes every element once, also with parents that do not fit', async () => {
    const written = renderComponentDiagramMermaid(
      diagram([
        { id: 'i', type: 'interface', name: 'I' },
        { id: 'a', type: 'component', name: 'A', parent: 'i' },
        { id: 'b', type: 'component', name: 'B', parent: 'c' },
        { id: 'c', type: 'component', name: 'C', parent: 'b' },
        { id: 'd', type: 'component', name: 'D', parent: 'gone' },
      ]),
    );
    const { nodes } = await read(written);
    expect([...nodes.keys()].sort()).toEqual(['n0', 'n1', 'n2', 'n3', 'n4']);
    expect([...nodes.values()].every((n) => !n.group && !n.parent)).toBe(true);
  });

  it('escapes special characters everywhere, and Mermaid shows them', async () => {
    const written = renderComponentDiagramMermaid({
      ...diagram(
        [
          { id: 'p', type: 'package', name: SPECIAL, description: SPECIAL },
          { id: 'c', type: 'component', name: SPECIAL, parent: 'p' },
          { id: 'i', type: 'interface', name: SPECIAL },
        ],
        [{ id: 't', kind: 'requires', from: 'c', to: 'i', label: SPECIAL }],
      ),
      name: SPECIAL,
    });
    const { title, nodes, edges } = await read(written);
    expect(title).toBe(SPECIAL);
    expect([...nodes.values()].map((n) => n.label)).toEqual([SPECIAL, SPECIAL, SPECIAL]);
    expect(edges[0]?.label).toBe(SPECIAL);
  });

  it.each([
    'direction TB',
    'Direction lr',
    'end',
    'subgraph x',
    'a --> b',
    'x"]\nn9["y',
    '}',
    '- item',
    '1. item',
    '`**md**`',
    '<br/>',
    '»<br/>«',
    '@{ shape: fork }',
    '%%{init: {}}%%',
    'style n0 fill:#f;',
    ' ',
    '\n',
  ])('is not broken by the text %j', async (value) => {
    const written = renderComponentDiagramMermaid({
      ...diagram(
        [
          { id: value, type: 'package', name: value, description: value },
          { id: 'c', type: 'component', name: value, stereotype: value, parent: value },
          { id: 'i', type: 'interface', name: value },
        ],
        [
          { id: value, kind: 'requires', from: 'c', to: 'i', label: value },
          { id: 't', kind: 'depends-on', from: value, to: 'gone', label: value },
        ],
      ),
      name: value,
      description: value,
    });
    const { nodes, edges } = await read(written);
    expect([...nodes.keys()].sort()).toEqual(['n0', 'n1', 'n2']);
    expect(edges.map(({ from, to }) => [from, to])).toEqual([['n1', 'n2']]);
  });

  it('gives Mermaid text that it parses, for any diagram', async () => {
    await fc.assert(
      fc.asyncProperty(
        diagrams,
        fc.array(anyText, { minLength: 4, maxLength: 4 }),
        async (generated, texts) => {
          // Also with names, stereotypes and labels of only white space or empty.
          const renamed: ComponentDiagram = {
            ...generated,
            elements: generated.elements.map((element, i) => ({
              ...element,
              name: texts[i]!,
              description: texts[(i + 1) % 4]!,
              ...(element.type === 'component' ? { stereotype: texts[(i + 2) % 4]! } : {}),
            })),
            relations: generated.relations.map((r, i) => ({ ...r, label: texts[i]! })),
          };
          for (const model of [generated, renamed]) {
            await expect(read(renderComponentDiagramMermaid(model))).resolves.toBeDefined();
          }
        },
      ),
      RUNS,
    );
  }, 600_000);

  it('is the content of the Mermaid exporter', async () => {
    const exporter = componentDiagramKind.exporters.find((e) => e.id === 'mermaid');
    expect(await exporter?.export(sample, { baseName: 'shop' })).toEqual([
      {
        name: 'shop.mmd',
        mediaType: 'text/vnd.mermaid',
        content: renderComponentDiagramMermaid(sample),
      },
    ]);
  });
});
