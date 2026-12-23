import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DIRECTIONS,
  type Graph,
  type GraphNode,
  type Rect,
  SPACINGS,
  layoutGraph,
} from '@gravionlabs/cartouche-format';
import { nestedGraph } from './testing/nested';

const size = { width: 100, height: 40 };
const graph: Graph = {
  nodes: [
    { id: 'a', ...size },
    { id: 'b', ...size },
  ],
  edges: [{ id: 'e', source: 'a', target: 'b' }],
};

const at = (rects: ReadonlyMap<string, Rect>, id: string) => rects.get(id)!;

describe('layoutGraph', () => {
  it.each(DIRECTIONS)('lets the edges run %s', (direction) => {
    const { nodes } = layoutGraph(graph, { direction });
    const [a, b] = [at(nodes, 'a'), at(nodes, 'b')];
    const ahead = {
      'top-bottom': b.y - a.y,
      'bottom-top': a.y - b.y,
      'left-right': b.x - a.x,
      'right-left': a.x - b.x,
    }[direction];
    expect(ahead).toBeGreaterThan(0);
  });

  it('gives top-left corners, the sizes and the bounds', () => {
    const { nodes, bounds } = layoutGraph(graph);
    expect(at(nodes, 'a')).toEqual({ x: 0, y: 0, ...size });
    expect(at(nodes, 'b')).toEqual({ x: 0, y: 100, ...size });
    expect(bounds).toEqual({ x: 0, y: 0, width: 100, height: 140 });
  });

  it('leaves more room when spacious', () => {
    const gap = (spacing: 'compact' | 'spacious') =>
      at(layoutGraph(graph, { spacing }).nodes, 'b').y;
    expect(gap('spacious')).toBeGreaterThan(gap('compact'));
  });

  it('keeps room for labels of parallel edges and of loops', () => {
    const label = { width: 80, height: 20 };
    const { labels } = layoutGraph({
      nodes: graph.nodes,
      edges: [
        { id: 'one', source: 'a', target: 'b', label },
        { id: 'two', source: 'a', target: 'b', label },
        { id: 'loop', source: 'a', target: 'a' },
      ],
    });
    expect([...labels.keys()]).toEqual(['one', 'two']);
    expect(at(labels, 'one')).not.toEqual(at(labels, 'two'));
  });

  it('is deterministic', () => {
    expect(layoutGraph(graph)).toEqual(layoutGraph(graph));
  });

  it('gives empty bounds for an empty graph', () => {
    expect(layoutGraph({ nodes: [], edges: [] }).bounds).toEqual({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });
  });

  it('refuses an edge to a node that is not there', () => {
    expect(() =>
      layoutGraph({ nodes: graph.nodes, edges: [{ id: 'e', source: 'a', target: 'z' }] }),
    ).toThrow('The edge "e"');
  });
});

describe('layoutGraph with nodes inside nodes', () => {
  const inner = { width: 100, height: 40 };
  const outer = { width: 0, height: 0, padding: 10, heading: 20 };

  it('makes a node as large as what is in it, with room for its heading and padding', () => {
    const { nodes, bounds } = layoutGraph({
      nodes: [
        { id: 'p', ...outer },
        { id: 'a', parent: 'p', ...inner },
      ],
      edges: [],
    });
    expect(at(nodes, 'p')).toEqual({ x: 0, y: 0, width: 120, height: 80 });
    expect(at(nodes, 'a')).toEqual({ x: 10, y: 30, ...inner });
    expect(bounds).toEqual(at(nodes, 'p'));
  });

  it('takes the size of a node as the least it has', () => {
    const { nodes } = layoutGraph({
      nodes: [
        { id: 'p', width: 300, height: 200 },
        { id: 'a', parent: 'p', ...inner },
      ],
      edges: [],
    });
    expect(at(nodes, 'p')).toEqual({ x: 0, y: 0, width: 300, height: 200 });
  });

  it.each(DIRECTIONS)('places the nodes inside as those outside: %s', (direction) => {
    for (const spacing of SPACINGS) {
      const flat = layoutGraph(graph, { direction, spacing }).nodes;
      const { nodes } = layoutGraph(
        {
          nodes: [{ id: 'p', ...outer }, ...graph.nodes.map((n) => ({ ...n, parent: 'p' }))],
          edges: graph.edges,
        },
        { direction, spacing },
      );
      for (const axis of ['x', 'y'] as const) {
        expect(at(nodes, 'b')[axis] - at(nodes, 'a')[axis]).toBe(
          at(flat, 'b')[axis] - at(flat, 'a')[axis],
        );
      }
    }
  });

  it('counts an edge across a border for the outer nodes', () => {
    const { nodes, labels } = layoutGraph({
      nodes: [
        { id: 'p', ...outer },
        { id: 'a', parent: 'p', ...inner },
        { id: 'b', ...inner },
      ],
      edges: [{ id: 'e', source: 'a', target: 'b', label: { width: 50, height: 20 } }],
    });
    expect(at(nodes, 'b').y).toBeGreaterThanOrEqual(at(nodes, 'p').y + at(nodes, 'p').height);
    expect(at(labels, 'e').y).toBeGreaterThanOrEqual(at(nodes, 'p').y + at(nodes, 'p').height);
  });

  it('keeps room for the label of an edge to a node that holds the other', () => {
    const { nodes, labels, bounds } = layoutGraph({
      nodes: [
        { id: 'p', ...outer },
        { id: 'a', parent: 'p', ...inner },
      ],
      edges: [{ id: 'e', source: 'a', target: 'p', label: { width: 50, height: 20 } }],
    });
    const [p, label] = [at(nodes, 'p'), at(labels, 'e')];
    expect(apart(p, label)).toBe(true);
    expect(holds(bounds, label)).toBe(true);
  });

  it('gives the same result for the same graph', () => {
    expect(layoutGraph(nestedGraph())).toEqual(layoutGraph(nestedGraph()));
  });

  it.each([
    ['a parent that is not there', [{ id: 'a', parent: 'z', ...inner }], 'the parent "z"'],
    ['a node inside itself', [{ id: 'a', parent: 'a', ...inner }], 'form a cycle'],
    [
      'parents in a circle',
      [
        { id: 'c', parent: 'a', ...inner },
        { id: 'a', parent: 'b', ...inner },
        { id: 'b', parent: 'a', ...inner },
      ],
      'form a cycle',
    ],
  ])('refuses %s', (_, nodes, message) => {
    expect(() => layoutGraph({ nodes, edges: [] })).toThrow(message);
  });

  it('refuses an edge to a node that is not there', () => {
    expect(() =>
      layoutGraph({
        nodes: [
          { id: 'p', ...outer },
          { id: 'a', parent: 'p', ...inner },
        ],
        edges: [{ id: 'e', source: 'a', target: 'z' }],
      }),
    ).toThrow('The edge "e"');
  });

  it('takes nodes as deep as there are', () => {
    const nodes = Array.from({ length: 2000 }, (_, i) => ({
      id: `n${i}`,
      ...inner,
      ...(i > 0 ? { parent: `n${i - 1}` } : {}),
    }));
    expect(layoutGraph({ nodes, edges: [] }).nodes.size).toBe(2000);
  });

  // The assertions are in `check`.
  // oxlint-disable-next-line vitest/expect-expect
  it('keeps every node inside its parent and clear of all others, for any tree and edges', () => {
    fc.assert(fc.property(trees(8, 3), check), { numRuns: 2000 });
    fc.assert(fc.property(trees(30, 2), check), { numRuns: 300 });
  }, 60_000);
});

const right = (r: Rect) => r.x + r.width;
const bottom = (r: Rect) => r.y + r.height;
// The places are sums of fractions.
const EPSILON = 1e-6;
const apart = (a: Rect, b: Rect): boolean =>
  right(a) <= b.x + EPSILON ||
  right(b) <= a.x + EPSILON ||
  bottom(a) <= b.y + EPSILON ||
  bottom(b) <= a.y + EPSILON;
const holds = (box: Rect, r: Rect, padding = 0, heading = 0): boolean =>
  r.x >= box.x + padding - EPSILON &&
  r.y >= box.y + padding + heading - EPSILON &&
  right(r) <= right(box) - padding + EPSILON &&
  bottom(r) <= bottom(box) - padding + EPSILON;

interface Tree {
  readonly graph: Graph;
  readonly direction: (typeof DIRECTIONS)[number];
  readonly spacing: (typeof SPACINGS)[number];
}

/** Forests of up to `most` nodes, listed in any order, with edges between any two of them. */
function trees(most: number, edgesPerNode: number): fc.Arbitrary<Tree> {
  const length = fc.integer({ min: 0, max: 12 }).map((n) => n * 16);
  // A label without a width or a height has no place.
  const side = fc.integer({ min: 1, max: 12 }).map((n) => n * 16);
  return fc.integer({ min: 1, max: most }).chain((count) => {
    const node = fc.integer({ min: 0, max: count - 1 }).map((i) => `n${i}`);
    return fc.record({
      graph: fc.record({
        // The parent of a node comes before it in this list, so there is no cycle.
        nodes: fc
          .tuple(
            ...Array.from({ length: count }, (_, i) =>
              fc.record({
                id: fc.constant(`n${i}`),
                width: length,
                height: length,
                padding: fc.integer({ min: 0, max: 24 }),
                heading: fc.integer({ min: 0, max: 32 }),
                parent: i
                  ? fc.option(
                      fc.integer({ min: 0, max: i - 1 }).map((p) => `n${p}`),
                      { nil: undefined },
                    )
                  : fc.constant(undefined),
              }),
            ),
          )
          .chain((nodes) => fc.shuffledSubarray(nodes, { minLength: count })),
        edges: fc
          .array(
            fc.record(
              { source: node, target: node, label: fc.record({ width: side, height: side }) },
              { requiredKeys: ['source', 'target'] },
            ),
            { maxLength: count * edgesPerNode, size: 'max' },
          )
          .map((edges) => edges.map((edge, i) => ({ id: `e${i}`, ...edge }))),
      }),
      direction: fc.constantFrom(...DIRECTIONS),
      spacing: fc.constantFrom(...SPACINGS),
    });
  });
}

function check({ graph, direction, spacing }: Tree): void {
  const { nodes, bounds } = layoutGraph(graph, { direction, spacing });
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const holdersOf = ({ parent }: GraphNode): string[] =>
    parent === undefined ? [] : [parent, ...holdersOf(byId.get(parent)!)];
  const wrong = graph.nodes.flatMap((node) => {
    const rect = at(nodes, node.id);
    const holders = holdersOf(node);
    const parent = byId.get(node.parent ?? '');
    const found: string[] = [];
    if (rect.width < node.width || rect.height < node.height) found.push(`${node.id} shrank`);
    if (!holds(bounds, rect)) found.push(`${node.id} is out of bounds`);
    if (parent && !holds(at(nodes, parent.id), rect, parent.padding, parent.heading)) {
      found.push(`${node.id} is not in ${parent.id}`);
    }
    for (const other of graph.nodes) {
      const related =
        other === node || holders.includes(other.id) || holdersOf(other).includes(node.id);
      if (!related && !apart(rect, at(nodes, other.id))) {
        found.push(`${node.id} overlaps ${other.id}`);
      }
    }
    return found;
  });
  expect(wrong).toEqual([]);
}
