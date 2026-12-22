// The layered layout places what dagre places, from which it is rewritten.

import dagre from '@dagrejs/dagre';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DIRECTIONS, type Direction } from './direction';
import { type LayeredEdge, type LayeredNode, layeredLayout } from './layered';

const RANKDIR = {
  'top-bottom': 'TB',
  'bottom-top': 'BT',
  'left-right': 'LR',
  'right-left': 'RL',
} as const;

interface Input {
  readonly nodes: readonly LayeredNode[];
  readonly edges: readonly LayeredEdge[];
  readonly direction: Direction;
}

function byDagre({ nodes, edges, direction }: Input) {
  const graph = new dagre.graphlib.Graph({ multigraph: true });
  graph.setGraph({ rankdir: RANKDIR[direction], nodesep: 40, ranksep: 70 });
  graph.setDefaultEdgeLabel(() => ({}));
  for (const { id, width, height } of nodes) graph.setNode(id, { width, height });
  edges.forEach(({ source, target, label }, i) => {
    const room = label ? { ...label, labelpos: 'c' as const } : {};
    graph.setEdge(nodes[source].id, nodes[target].id, room, `e${i}`);
  });
  dagre.layout(graph);
  return {
    nodes: nodes.map(({ id }) => ({ x: graph.node(id).x, y: graph.node(id).y })),
    labels: edges.map(({ source, target, label }, i) => {
      if (!label) return undefined;
      const { x, y } = graph.edge(nodes[source].id, nodes[target].id, `e${i}`);
      return { x: x ?? NaN, y: y ?? NaN };
    }),
  };
}

const sameAsDagre = (input: Input): void => {
  const { nodes, edges, direction } = input;
  const placed = layeredLayout(nodes, edges, { direction, nodeSep: 40, layerSep: 70 });
  expect(placed).toEqual(byDagre(input));
};

/** Graphs of up to `most` nodes with cycles, parallel edges, edges of a node to itself and labels. */
function graphs(most: number, edgesPerNode: number): fc.Arbitrary<Input> {
  const length = fc.integer({ min: 0, max: 12 }).map((n) => n * 16);
  const size = fc.record({ width: length, height: length });
  return fc.integer({ min: 1, max: most }).chain((count) => {
    const node = fc.integer({ min: 0, max: count - 1 });
    return fc.record({
      nodes: fc
        .record({
          sizes: fc.array(size, { minLength: count, maxLength: count }),
          // Ids that are numbers are placed in another order.
          numbers: fc.boolean(),
        })
        .map(({ sizes, numbers }) =>
          sizes.map((s, i) => ({ id: numbers && i % 3 ? `${count - i}` : `n${i}`, ...s })),
        ),
      edges: fc.array(
        fc.record(
          { source: node, target: node, label: size },
          { requiredKeys: ['source', 'target'] },
        ),
        { maxLength: Math.round(count * edgesPerNode), size: 'max' },
      ),
      direction: fc.constantFrom(...DIRECTIONS),
    });
  });
}

describe('layeredLayout', () => {
  it('places nothing for no nodes', () => {
    expect(
      layeredLayout([], [], { direction: 'top-bottom', nodeSep: 1, layerSep: 1 }).nodes,
    ).toEqual([]);
    sameAsDagre({ nodes: [], edges: [], direction: 'top-bottom' });
  });

  // The assertions are in `sameAsDagre`.
  // oxlint-disable-next-line vitest/expect-expect
  it('places small graphs as dagre does', () => {
    fc.assert(fc.property(graphs(6, 3), sameAsDagre), { numRuns: 2000 });
  });

  // The assertions are in `sameAsDagre`.
  // oxlint-disable-next-line vitest/expect-expect
  it('places larger and denser graphs as dagre does', () => {
    fc.assert(fc.property(graphs(30, 2), sameAsDagre), { numRuns: 200 });
    fc.assert(fc.property(graphs(10, 12), sameAsDagre), { numRuns: 200 });
  }, 60_000);
});
