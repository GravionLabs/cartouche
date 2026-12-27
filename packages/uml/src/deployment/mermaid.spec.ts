// @vitest-environment jsdom
// Mermaid sanitizes labels with DOMPurify, which needs a document.
import {
  type DeploymentDiagram,
  deploymentDiagramKind,
  type DeploymentElement,
  type DeploymentRelation,
  parseDeploymentDiagram,
  renderDeploymentDiagramMermaid,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';
import shop from '../../../../testdata/deployment-diagram/shop.uml.yaml?raw';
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
  elements: DeploymentElement[],
  relations: DeploymentRelation[] = [],
): DeploymentDiagram {
  return { ...deploymentDiagramKind.create('A'), elements, relations };
}

const sample = parseDeploymentDiagram(`kind: deployment-diagram
version: 1
name: Shop
direction: left-right
elements:
  - id: cluster
    name: Cluster
    stereotype: execution environment
  - id: worker
    name: Worker
    parent: cluster
  - id: orders
    type: artifact
    name: orders.jar
    parent: worker
  - id: config
    type: artifact
    name: orders.yaml
    parent: worker
  - id: database
    name: Database server
    stereotype: device
  - id: backup
    name: Backup
relations:
  - id: stores
    kind: communication-path
    from: worker
    to: database
    label: TCP
  - id: copies
    kind: communication-path
    from: database
    to: backup
  - id: reads
    kind: depends-on
    from: orders
    to: config
`);

describe('renderDeploymentDiagramMermaid', () => {
  it('writes a flowchart with blocks, the shapes and the lines of the relations', async () => {
    const written = renderDeploymentDiagramMermaid(sample);
    expect(written.replace(/^ {2}accDescr: .*\n/m, '')).toBe(`flowchart LR
  accTitle: Shop
  subgraph n0["«execution environment»<br/>Cluster"]
    subgraph n1["Worker"]
      n2[/"orders.jar"/]
      n3[/"orders.yaml"/]
    end
  end
  n4[["«device»<br/>Database server"]]
  n5[["Backup"]]
  n1 ---|"TCP"| n4
  n4 --- n5
  n2 -.-> n3
`);
    expect(written).toMatch(/^ {2}accDescr: \S/m);
    const { title, direction, nodes, edges } = await read(written);
    expect(title).toBe('Shop');
    expect(direction).toBe('LR');
    expect(nodes.get('n0')).toMatchObject({ group: true });
    expect(nodes.get('n1')).toMatchObject({ group: true, parent: 'n0' });
    expect(nodes.get('n2')).toMatchObject({ group: false, parent: 'n1', shape: 'lean_right' });
    expect(nodes.get('n5')).toMatchObject({ group: false, shape: 'subroutine' });
    expect(edges.map((e) => [e.pattern, e.head, e.label])).toEqual([
      ['normal', 'none', 'TCP'],
      ['normal', 'none', ''],
      ['dotted', 'arrow_point', ''],
    ]);
  });

  it('writes an empty diagram, top to bottom', async () => {
    const written = renderDeploymentDiagramMermaid(deploymentDiagramKind.create('A'));
    expect(written).toBe('flowchart TB\n  accTitle: A\n  accDescr: An empty deployment diagram.\n');
    await read(written);
  });

  it('names what a flowchart cannot show in comments', async () => {
    const written = renderDeploymentDiagramMermaid(
      diagram(
        [
          { id: 'p', type: 'node', name: 'P', description: 'first\nstep' },
          { id: 'o', type: 'node', name: 'O', parent: 'p' },
          { id: 'c', type: 'artifact', name: 'C', parent: 'o' },
        ],
        [
          { id: 'up', kind: 'depends-on', from: 'c', to: 'p', label: 'l' },
          { id: 'down', kind: 'communication-path', from: 'p', to: 'o' },
          { id: 'lost', kind: 'depends-on', from: 'c', to: 'gone' },
          { id: 'self', kind: 'depends-on', from: 'c', to: 'c' },
        ],
      ),
    );
    expect(written).toContain('%% not shown: description of P: first step\n');
    expect(written).toContain(
      '%% not shown: depends-on relation up from C to P with l, one of its ends lies in the other\n',
    );
    expect(written).toContain(
      '%% not shown: communication-path relation down from P to O, one of its ends lies in the other\n',
    );
    expect(written).toContain(
      '%% not shown: depends-on relation lost from C to gone (unknown), an element it names does not exist\n',
    );
    const { edges } = await read(written);
    expect(edges.map(({ from, to }) => [from, to])).toEqual([['n2', 'n2']]);
  });

  it('writes every element once, also with parents that do not fit', async () => {
    const written = renderDeploymentDiagramMermaid(
      diagram([
        { id: 'i', type: 'artifact', name: 'I' },
        { id: 'a', type: 'node', name: 'A', parent: 'i' },
        { id: 'b', type: 'node', name: 'B', parent: 'c' },
        { id: 'c', type: 'node', name: 'C', parent: 'b' },
        { id: 'd', type: 'node', name: 'D', parent: 'gone' },
        { id: 'e', type: 'node', name: 'E', parent: 'e' },
      ]),
    );
    const { nodes } = await read(written);
    expect([...nodes.keys()].sort()).toEqual(['n0', 'n1', 'n2', 'n3', 'n4', 'n5']);
    expect([...nodes.values()].every((n) => !n.group && !n.parent)).toBe(true);
  });

  it('escapes special characters everywhere, and Mermaid shows them', async () => {
    const written = renderDeploymentDiagramMermaid({
      ...diagram(
        [
          { id: 'p', type: 'node', name: SPECIAL, description: SPECIAL },
          { id: 'c', type: 'artifact', name: SPECIAL, parent: 'p' },
          { id: 'n', type: 'node', name: SPECIAL },
          { id: 'd', type: 'artifact', name: SPECIAL },
        ],
        [{ id: 't', kind: 'depends-on', from: 'c', to: 'd', label: SPECIAL }],
      ),
      name: SPECIAL,
    });
    const { title, nodes, edges } = await read(written);
    expect(title).toBe(SPECIAL);
    expect([...nodes.values()].map((n) => n.label)).toEqual([SPECIAL, SPECIAL, SPECIAL, SPECIAL]);
    expect(edges[0]?.label).toBe(SPECIAL);
  });

  it.each([
    'direction TB',
    'Direction lr',
    'end',
    'subgraph x',
    'a --> b',
    'x"]\nn9["y',
    '/]',
    '"/]',
    ']]',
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
    const written = renderDeploymentDiagramMermaid({
      ...diagram(
        [
          { id: value, type: 'node', name: value, description: value },
          { id: 'c', type: 'artifact', name: value, parent: value },
          { id: 'n', type: 'node', name: value, stereotype: value },
          { id: 'd', type: 'artifact', name: value },
        ],
        [
          { id: value, kind: 'depends-on', from: 'c', to: 'd', label: value },
          { id: 't', kind: 'depends-on', from: value, to: 'gone', label: value },
        ],
      ),
      name: value,
      description: value,
    });
    const { nodes, edges } = await read(written);
    expect([...nodes.keys()].sort()).toEqual(['n0', 'n1', 'n2', 'n3']);
    expect(edges.map(({ from, to }) => [from, to])).toEqual([['n1', 'n3']]);
  });

  it('gives Mermaid text that it parses, for any diagram', async () => {
    await read(renderDeploymentDiagramMermaid(parseDeploymentDiagram(shop)));
    await fc.assert(
      fc.asyncProperty(
        diagrams,
        fc.array(anyText, { minLength: 4, maxLength: 4 }),
        async (generated, texts) => {
          // Also with names, stereotypes and labels of only white space or empty.
          const renamed: DeploymentDiagram = {
            ...generated,
            elements: generated.elements.map((element, i) => ({
              ...element,
              name: texts[i]!,
              description: texts[(i + 1) % 4]!,
              ...(element.type === 'node' ? { stereotype: texts[(i + 2) % 4]! } : {}),
            })),
            relations: generated.relations.map((r, i) => ({ ...r, label: texts[i]! })),
          };
          for (const model of [generated, renamed]) {
            await expect(read(renderDeploymentDiagramMermaid(model))).resolves.toBeDefined();
          }
        },
      ),
      RUNS,
    );
  }, 600_000);

  it('is the content of the Mermaid exporter', async () => {
    const exporter = deploymentDiagramKind.exporters.find((e) => e.id === 'mermaid');
    expect(await exporter?.export(sample, { baseName: 'shop' })).toEqual([
      {
        name: 'shop.mmd',
        mediaType: 'text/vnd.mermaid',
        content: renderDeploymentDiagramMermaid(sample),
      },
    ]);
  });
});
