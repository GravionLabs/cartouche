// @vitest-environment jsdom
import {
  type C4Diagram,
  c4DiagramKind,
  parseC4Diagram,
  renderC4DiagramMermaid,
} from '@gravionlabs/cartouche-c4';
import { describe, expect, it } from 'vitest';
import type { C4Element, C4Relation } from './model';
import { read } from './testing-mermaid';

const SPECIAL =
  'a "b" \'c\' <d> & #e; #quot; `f` \\g ~h~ *i* $j$ %% {k} (l) [m]: n; o | p / q __init__ _x_';

function diagram(elements: C4Element[], relations: C4Relation[] = []): C4Diagram {
  return { ...c4DiagramKind.create('A'), elements, relations };
}

const sample = parseC4Diagram(`kind: c4-diagram
version: 1
name: Shop
direction: left-right
elements:
  - id: customer
    type: person
    name: Customer
  - id: shop
    type: boundary
    name: Shop
  - id: web
    type: container
    name: Web app
    technology: Angular
    description: Where customers order.
    parent: shop
  - id: database
    type: container
    name: Database
    technology: PostgreSQL
    shape: database
    parent: shop
  - id: jobs
    type: container
    name: Jobs
    shape: queue
    parent: shop
  - id: payments
    name: Payment provider
    external: true
relations:
  - id: orders
    from: customer
    to: web
    text: Orders goods
    technology: HTTPS
  - id: stores
    from: web
    to: database
    text: Reads and writes orders
  - id: queues
    from: web
    to: jobs
    technology: AMQP
  - id: pays
    from: web
    to: payments
`);

describe('renderC4DiagramMermaid', () => {
  it('writes a flowchart with a subgraph, shapes, a class and labelled arrows', async () => {
    const written = renderC4DiagramMermaid(sample);
    expect(written.replace(/^ {2}accDescr: .*\n/m, '')).toBe(`flowchart LR
  accTitle: Shop
  n0(["Customer<br/>[Person]"])
  subgraph n1["Shop<br/>[Boundary]"]
    n2["Web app<br/>[Container: Angular]"]
    n3[("Database<br/>[Container: PostgreSQL]")]
    n4[["Jobs<br/>[Container]"]]
  end
  n5["Payment provider<br/>[Software system]"]
  n0 -->|"Orders goods<br/>[HTTPS]"| n2
  n2 -->|"Reads and writes orders"| n3
  n2 -->|"[AMQP]"| n4
  n2 --> n5
  classDef external fill:#8a8a8a,stroke:#5f5f5f,color:#ffffff
  class n5 external
  %% description of Web app: Where customers order.
`);
    const { direction, nodes, edges } = await read(written);
    expect(direction).toBe('LR');
    expect(nodes.get('n0')).toMatchObject({ shape: 'stadium', external: false });
    expect(nodes.get('n1')).toMatchObject({ group: true });
    expect(nodes.get('n3')).toMatchObject({ shape: 'cylinder', parent: 'n1' });
    expect(nodes.get('n4')).toMatchObject({ shape: 'subroutine', parent: 'n1' });
    expect(nodes.get('n5')).toMatchObject({ external: true });
    expect(edges.map((e) => e.label)).toEqual([
      'Orders goods<br/>[HTTPS]',
      'Reads and writes orders',
      '[AMQP]',
      '',
    ]);
  });

  it.each([
    ['top-bottom', 'TB'],
    ['bottom-top', 'BT'],
    ['right-left', 'RL'],
  ] as const)('writes the direction %s as %s', (direction, written) => {
    expect(renderC4DiagramMermaid({ ...diagram([]), direction })).toMatch(
      new RegExp(`^flowchart ${written}\n`),
    );
  });

  it('writes an empty diagram, top to bottom', async () => {
    const written = renderC4DiagramMermaid(diagram([]));
    expect(written).toBe('flowchart TB\n  accTitle: A\n  accDescr: An empty C4 diagram.\n');
    await read(written);
  });

  it('marks an external boundary', async () => {
    const { nodes } = await read(
      renderC4DiagramMermaid(
        diagram([
          { id: 'b', type: 'boundary', name: 'B', external: true },
          { id: 's', type: 'system', name: 'S', parent: 'b' },
        ]),
      ),
    );
    expect(nodes.get('n0')).toMatchObject({ group: true, external: true });
  });

  it('names the relations it cannot show in comments', async () => {
    const written = renderC4DiagramMermaid(
      diagram(
        [
          { id: 'o', type: 'boundary', name: 'O' },
          { id: 'i', type: 'boundary', name: 'I', parent: 'o' },
          { id: 's', type: 'system', name: 'S', parent: 'i' },
        ],
        [
          { id: 'up', from: 's', to: 'o', text: 't', technology: 'x' },
          { id: 'down', from: 'o', to: 'i' },
          { id: 'self', from: 'o', to: 'o' },
          { id: 'lost', from: 's', to: 'gone' },
          { id: 'leaf', from: 's', to: 's' },
        ],
      ),
    );
    expect(written).toContain(
      '%% not shown: relation up from S to O with t<br/>[x], one of its ends lies in the other\n',
    );
    expect(written).toContain(
      '%% not shown: relation down from O to I, one of its ends lies in the other\n',
    );
    expect(written).toContain(
      '%% not shown: relation self from O to O, it leads from a boundary to itself\n',
    );
    expect(written).toContain(
      '%% not shown: relation lost from S to gone (unknown), an element it names does not exist\n',
    );
    const { edges } = await read(written);
    expect(edges.map(({ from, to }) => [from, to])).toEqual([['n2', 'n2']]);
  });

  it('writes every element once, also with parents that do not fit', async () => {
    const written = renderC4DiagramMermaid(
      diagram([
        { id: 's', type: 'system', name: 'S' },
        { id: 'a', type: 'system', name: 'A', parent: 's' },
        { id: 'b', type: 'boundary', name: 'B', parent: 'c' },
        { id: 'c', type: 'boundary', name: 'C', parent: 'b' },
        { id: 'd', type: 'system', name: 'D', parent: 'gone' },
        { id: 'e', type: 'boundary', name: 'E', parent: 'e' },
      ]),
    );
    const { nodes } = await read(written);
    expect([...nodes.keys()].sort()).toEqual(['n0', 'n1', 'n2', 'n3', 'n4', 'n5']);
    expect([...nodes.values()].every((n) => !n.parent)).toBe(true);
  });

  it('escapes special characters everywhere, and Mermaid shows them', async () => {
    const written = renderC4DiagramMermaid({
      ...diagram(
        [
          { id: 'b', type: 'boundary', name: SPECIAL, description: SPECIAL },
          { id: 'c', type: 'container', name: SPECIAL, technology: SPECIAL, parent: 'b' },
          { id: 'p', type: 'person', name: SPECIAL },
        ],
        [{ id: 't', from: 'p', to: 'c', text: SPECIAL, technology: SPECIAL }],
      ),
      name: SPECIAL,
    });
    const { title, nodes, edges } = await read(written);
    expect(title).toBe(SPECIAL);
    expect(nodes.get('n0')?.label).toBe(`${SPECIAL}<br/>[Boundary]`);
    expect(nodes.get('n1')?.label).toBe(`${SPECIAL}<br/>[Container: ${SPECIAL}]`);
    expect(edges[0]?.label).toBe(`${SPECIAL}<br/>[${SPECIAL}]`);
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
    '@{ shape: fork }',
    '%%{init: {}}%%',
    'class n0 external',
    ' ',
    '\n',
  ])('is not broken by the text %j', async (value) => {
    const written = renderC4DiagramMermaid({
      ...diagram(
        [
          { id: value, type: 'boundary', name: value, description: value },
          { id: 'c', type: 'container', name: value, technology: value, parent: value },
          { id: 'p', type: 'person', name: value, description: value, external: true },
        ],
        [
          { id: value, from: 'p', to: 'c', text: value, technology: value },
          { id: 't', from: value, to: 'gone', text: value },
        ],
      ),
      name: value,
      description: value,
    });
    const { nodes, edges } = await read(written);
    expect([...nodes.keys()].sort()).toEqual(['n0', 'n1', 'n2']);
    expect(edges.map(({ from, to }) => [from, to])).toEqual([['n2', 'n1']]);
  });

  it('is the content of the Mermaid exporter', async () => {
    const exporter = c4DiagramKind.exporters.find((e) => e.id === 'mermaid');
    expect(await exporter?.export(sample, { baseName: 'shop' })).toEqual([
      {
        name: 'shop.mmd',
        mediaType: 'text/vnd.mermaid',
        content: renderC4DiagramMermaid(sample),
      },
    ]);
  });
});
