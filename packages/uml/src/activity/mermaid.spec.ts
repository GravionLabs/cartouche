// @vitest-environment jsdom
// Mermaid sanitizes labels with DOMPurify, which needs a document.
import {
  type ActivityDiagram,
  type ActivityFlow,
  type ActivityNode,
  activityDiagramKind,
  parseActivityDiagram,
  renderActivityDiagramMermaid,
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
      getAccDescription(): string;
      getDirection(): string;
      getData(): {
        nodes: {
          id: string;
          label?: string;
          shape?: string;
          isGroup?: boolean;
          parentId?: string;
        }[];
        edges: { start: string; end: string; label?: string }[];
      };
    };
  };
  // Mermaid keeps entity codes in a form of its own until it draws.
  const shown = (value: string) =>
    value.replace(/ﬂ°°(\d+)¶ß/g, (_, code: string) => String.fromCharCode(Number(code)));
  const { nodes, edges } = db.getData();
  return {
    title: shown(db.getAccTitle()),
    description: shown(db.getAccDescription()),
    direction: db.getDirection(),
    nodes: nodes
      .filter((n) => !n.isGroup)
      .map((n) => ({ id: n.id, label: shown(n.label ?? ''), shape: n.shape, lane: n.parentId })),
    // Mermaid lists the subgraphs last first.
    lanes: nodes
      .filter((n) => n.isGroup)
      .map((n) => ({ id: n.id, label: shown(n.label ?? '') }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    edges: edges.map((e) => ({ from: e.start, to: e.end, label: shown(e.label ?? '') })),
  };
}

function diagram(nodes: ActivityNode[], flows: ActivityFlow[] = []): ActivityDiagram {
  return { ...activityDiagramKind.create('A'), nodes, flows };
}

const sample = parseActivityDiagram(`kind: activity-diagram
version: 1
name: Order
direction: left-right
nodes:
  - id: start
    type: initial
  - id: check
    name: Check order
  - id: complete
    type: decision
  - id: split
    type: fork
  - id: end
    type: final
flows:
  - id: begin
    from: start
    to: check
  - id: checked
    from: check
    to: complete
  - id: accept
    from: complete
    to: split
    guard: all is there
  - id: done
    from: split
    to: end
`);

describe('renderActivityDiagramMermaid', () => {
  it('writes a flowchart with the direction, a shape for each type and the guards', async () => {
    const written = renderActivityDiagramMermaid(sample);
    expect(written).toBe(`flowchart LR
  accTitle: Order
  accDescr: 1 action and 4 flows. After the start#58; Check order. After Check order#58; the decision. After the decision#58; the fork #91;all is there#93;. After the fork#58; the end.
  n0@{ shape: f-circ }
  n1("Check order")
  n2{"#160;"}
  n3@{ shape: fork }
  n4@{ shape: fr-circ }
  n0 --> n1
  n1 --> n2
  n2 -->|"[all is there]"| n3
  n3 --> n4
`);
    const { direction, nodes, edges } = await read(written);
    expect(direction).toBe('LR');
    expect(nodes.map((n) => n.shape)).toEqual([
      'f-circ',
      'roundedRect',
      'diamond',
      'fork',
      'fr-circ',
    ]);
    expect(edges.map((e) => e.label)).toContain('[all is there]');
  });

  it('writes an empty diagram, top to bottom', async () => {
    const written = renderActivityDiagramMermaid(activityDiagramKind.create('A'));
    expect(written).toBe('flowchart TB\n  accTitle: A\n  accDescr: An empty activity diagram.\n');
    await read(written);
  });

  it.each([
    ['top-bottom', 'TB'],
    ['bottom-top', 'BT'],
    ['left-right', 'LR'],
    ['right-left', 'RL'],
  ] as const)('writes the direction %s', async (direction, code) => {
    const written = renderActivityDiagramMermaid({ ...sample, direction });
    expect(written.split('\n')[0]).toBe(`flowchart ${code}`);
    expect((await read(written)).direction).toBe(code);
  });

  it('writes a subgraph per lane, its nodes in it, and the flows after them', async () => {
    const written = renderActivityDiagramMermaid({
      ...diagram(
        [
          { id: 'a', type: 'action', name: 'A', lane: 'warehouse' },
          { id: 'b', type: 'action', name: 'B' },
          { id: 'c', type: 'action', name: 'C', lane: 'sales' },
          { id: 'd', type: 'action', name: 'D', lane: 'gone', description: 'x' },
          { id: 'e', type: 'fork', lane: 'warehouse' },
        ],
        [{ id: 't', from: 'a', to: 'c' }],
      ),
      lanes: [
        { id: 'sales', name: 'Sales' },
        { id: 'empty', name: 'Nobody' },
        { id: 'warehouse', name: 'Warehouse' },
      ],
    });
    expect(written.slice(written.indexOf('  subgraph'))).toBe(`  subgraph l0["Sales"]
    n2("C")
  end
  subgraph l1["Nobody"]
  end
  subgraph l2["Warehouse"]
    n0("A")
    n4@{ shape: fork }
  end
  n1("B")
  n3("D")
  n0 --> n2
  %% not shown: description of D: x
`);
    const { nodes, lanes, edges } = await read(written);
    expect(lanes).toEqual([
      { id: 'l0', label: 'Sales' },
      { id: 'l1', label: 'Nobody' },
      { id: 'l2', label: 'Warehouse' },
    ]);
    expect(Object.fromEntries(nodes.map((n) => [n.id, n.lane]))).toEqual({
      n0: 'l2',
      n1: undefined,
      n2: 'l0',
      n3: undefined,
      n4: 'l2',
    });
    expect(edges).toHaveLength(1);
  });

  it('escapes the name of a lane, and Mermaid shows it', async () => {
    const written = renderActivityDiagramMermaid({
      ...diagram([]),
      lanes: [{ id: 'x', name: SPECIAL }],
    });
    expect((await read(written)).lanes).toEqual([{ id: 'l0', label: SPECIAL }]);
  });

  it.each(['direction TB', 'end', '- item', '1. item', '`**md**`', 'x"]\nn9["y', ' '])(
    'is not broken by a lane named %j',
    async (name) => {
      const written = renderActivityDiagramMermaid({
        ...diagram([{ id: 'a', type: 'action', name: 'A', lane: 'x' }]),
        lanes: [{ id: 'x', name }],
      });
      const { nodes, lanes } = await read(written);
      expect(nodes.map((n) => [n.id, n.lane])).toEqual([['n0', 'l0']]);
      expect(lanes.map((lane) => lane.id)).toEqual(['l0']);
    },
  );

  it('names what a flowchart cannot show in comments', async () => {
    const written = renderActivityDiagramMermaid(
      diagram(
        [
          { id: 'a', type: 'action', name: 'A', description: 'first\nstep' },
          { id: 'f', type: 'fork', description: 'both' },
        ],
        [{ id: 't', from: 'a', to: 'gone', guard: 'g' }],
      ),
    );
    expect(written).toContain('%% not shown: description of A: first step\n');
    expect(written).toContain('%% not shown: description of the fork node f: both\n');
    expect(written).toContain(
      '%% not shown: flow t from A to gone (unknown) with [g], a node it names does not exist\n',
    );
    const { nodes, edges } = await read(written);
    expect(nodes).toHaveLength(2);
    expect(edges).toEqual([]);
  });

  it('escapes special characters everywhere, and Mermaid shows them', async () => {
    const written = renderActivityDiagramMermaid({
      ...diagram(
        [
          { id: 'a', type: 'action', name: SPECIAL, description: SPECIAL },
          { id: 'd', type: 'decision', name: SPECIAL },
        ],
        [{ id: 't', from: 'a', to: 'd', guard: SPECIAL }],
      ),
      name: SPECIAL,
    });
    const { title, nodes, edges } = await read(written);
    expect(title).toBe(SPECIAL);
    expect(nodes.map((n) => n.label)).toEqual([SPECIAL, SPECIAL]);
    expect(edges[0]?.label).toBe(`[${SPECIAL}]`);
  });

  it.each([
    'direction TB',
    'Direction lr',
    'end',
    'subgraph x',
    'a --> b',
    'x"]\nn9["y',
    '}',
    '{',
    '- item',
    '1. item',
    '`**md**`',
    '@{ shape: fork }',
    '%%{init: {}}%%',
    'click n0 call x()',
    'style n0 fill:#f;',
    'fa:fa-car',
    ' ',
    '\n',
  ])('is not broken by the text %j', async (value) => {
    const written = renderActivityDiagramMermaid({
      ...diagram(
        [
          { id: value, type: 'action', name: value, description: value },
          { id: 'd', type: 'decision', name: value },
        ],
        [
          { id: 't', from: value, to: 'd', guard: value },
          { id: value, from: value, to: 'gone', guard: value },
        ],
      ),
      name: value,
      description: value,
    });
    const { nodes, edges } = await read(written);
    expect(nodes.map((n) => n.id)).toEqual(['n0', 'n1']);
    expect(edges.map(({ from, to }) => [from, to])).toEqual([['n0', 'n1']]);
  });

  it('gives Mermaid text that it parses, for any diagram', async () => {
    await fc.assert(
      fc.asyncProperty(
        diagrams,
        fc.array(anyText, { minLength: 4, maxLength: 4 }),
        async (generated, texts) => {
          // Also with names, descriptions and guards of only white space or empty.
          const renamed: ActivityDiagram = {
            ...generated,
            nodes: generated.nodes.map((node, i) =>
              node.type === 'action' || node.type === 'decision'
                ? { ...node, name: texts[i]!, description: texts[(i + 1) % 4]! }
                : node,
            ),
          };
          for (const model of [generated, renamed]) {
            await expect(read(renderActivityDiagramMermaid(model))).resolves.toBeDefined();
          }
        },
      ),
      RUNS,
    );
  }, 600_000);

  it('is the content of the Mermaid exporter', async () => {
    const exporter = activityDiagramKind.exporters.find((e) => e.id === 'mermaid');
    expect(await exporter?.export(sample, { baseName: 'orders' })).toEqual([
      {
        name: 'orders.mmd',
        mediaType: 'text/vnd.mermaid',
        content: renderActivityDiagramMermaid(sample),
      },
    ]);
  });
});
