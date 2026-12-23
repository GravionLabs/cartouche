// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// packages/core/src/layout.ts at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import { type Direction, SPACING_GAPS, type Spacing } from './direction';
import { layeredLayout } from './layered';
import type { Point, Rect, Size } from './point';

/**
 * A node of the graph. One that others name as their parent holds them: its `width` and `height` are then the
 * least it takes, and it grows as far as they need.
 */
export interface GraphNode extends Size {
  readonly id: string;
  /** The id of the node this one lies in. */
  readonly parent?: string;
  /** Room between the border of a node and the nodes inside it, on all sides; 0 when not set. */
  readonly padding?: number;
  /** Room at the top of a node for its heading, above the padding; 0 when not set. */
  readonly heading?: number;
}

export interface GraphEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  /** Room to keep free between the layers for a label of the edge. */
  readonly label?: Size;
}

export interface Graph {
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
}

export interface LayoutOptions {
  /** `top-bottom` when not set. */
  readonly direction?: Direction;
  /** `normal` when not set. */
  readonly spacing?: Spacing;
}

export interface GraphLayout {
  /** By node id; on the canvas, also for a node inside another. */
  readonly nodes: ReadonlyMap<string, Rect>;
  /** By edge id, for the edges that asked for room for a label. */
  readonly labels: ReadonlyMap<string, Rect>;
  /** The smallest rectangle around all nodes and labels. */
  readonly bounds: Rect;
}

/**
 * Places the nodes of a directed graph in layers (as dagre does, see `layered/`). The same graph gives the
 * same result. Every edge must join two nodes of the graph, and ids must be unique.
 *
 * Nodes with a parent lie fully inside it, and no other node overlaps it. The nodes of one parent are placed
 * among themselves first, then the parent as one node among its siblings. An edge between nodes of different
 * parents counts for the outermost nodes it joins that share one; an edge between a node and one that holds it
 * counts as an edge of the holder to itself. Throws for a parent that is not in the graph, and for parents
 * that form a cycle.
 */
export function layoutGraph(graph: Graph, options: LayoutOptions = {}): GraphLayout {
  return graph.nodes.some(({ parent }) => parent !== undefined)
    ? layoutNested(graph, options)
    : layoutFlat(graph, options);
}

/** A graph whose nodes lie side by side. */
function layoutFlat(graph: Graph, options: LayoutOptions): GraphLayout {
  const gaps = SPACING_GAPS[options.spacing ?? 'normal'];
  const index = new Map(graph.nodes.map(({ id }, i) => [id, i]));
  const placed = layeredLayout(
    graph.nodes,
    // A multigraph: several edges between the same two nodes are separate edges.
    graph.edges.map(({ id, source, target, label }) => {
      const from = index.get(source);
      const to = index.get(target);
      if (from === undefined || to === undefined) {
        throw unknownEnd(id);
      }
      return { source: from, target: to, label };
    }),
    {
      direction: options.direction ?? 'top-bottom',
      nodeSep: gaps.node,
      layerSep: gaps.layer,
    },
  );

  // The layout places centers; the canvas places top-left corners.
  const corner = ({ x, y }: Point, { width, height }: Size): Rect => ({
    x: x - width / 2,
    y: y - height / 2,
    width,
    height,
  });
  const nodes = new Map(
    graph.nodes.map((node, i) => [node.id, corner(placed.nodes[i], node)] as const),
  );
  const labels = new Map(
    graph.edges.flatMap(({ id, label }, i) =>
      label ? [[id, corner(placed.labels[i]!, label)] as const] : [],
    ),
  );
  return { nodes, labels, bounds: boundsOf([...nodes.values(), ...labels.values()]) };
}

function unknownEnd(edge: string): Error {
  return new Error(`The edge "${edge}" joins a node that is not in the graph`);
}

/** How many nodes hold each node. */
function depthsOf(byId: ReadonlyMap<string, GraphNode>): ReadonlyMap<string, number> {
  const depths = new Map<string, number>();
  for (const node of byId.values()) {
    // Up to a node whose depth is known or that has no parent, then down again.
    const path = new Set<GraphNode>();
    let at = node;
    while (!depths.has(at.id)) {
      if (path.has(at)) throw new Error(`The parents of the node "${at.id}" form a cycle`);
      path.add(at);
      if (at.parent === undefined) break;
      const parent = byId.get(at.parent);
      if (!parent) {
        throw new Error(
          `The node "${at.id}" has the parent "${at.parent}", which is not in the graph`,
        );
      }
      at = parent;
    }
    let depth = (depths.get(at.id) ?? -1) + 1;
    for (const below of [...path].reverse()) depths.set(below.id, depth++);
  }
  return depths;
}

/** The nodes of one parent, or those without one, and the edges that count among them. */
interface Level {
  readonly nodes: GraphNode[];
  readonly edges: GraphEdge[];
}

/** A graph with nodes inside nodes: each level is placed as a flat graph, from the inside to the outside. */
function layoutNested(graph: Graph, options: LayoutOptions): GraphLayout {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const depths = depthsOf(byId);
  const parentOf = ({ parent }: GraphNode): GraphNode => byId.get(parent!)!;

  const levels = new Map<string | undefined, Level>();
  const levelOf = (parent: string | undefined): Level => {
    let level = levels.get(parent);
    if (!level) levels.set(parent, (level = { nodes: [], edges: [] }));
    return level;
  };
  for (const node of graph.nodes) levelOf(node.parent).nodes.push(node);
  for (const edge of graph.edges) {
    let source = byId.get(edge.source);
    let target = byId.get(edge.target);
    if (!source || !target) throw unknownEnd(edge.id);
    // Up to the same depth; where the two are then one, it holds the other or is it.
    while (depths.get(source.id)! > depths.get(target.id)!) source = parentOf(source);
    while (depths.get(target.id)! > depths.get(source.id)!) target = parentOf(target);
    while (source.parent !== target.parent) {
      source = parentOf(source);
      target = parentOf(target);
    }
    levelOf(source.parent).edges.push({ ...edge, source: source.id, target: target.id });
  }

  const holders = graph.nodes
    .filter(({ id }) => levels.has(id))
    .sort((a, b) => depths.get(b.id)! - depths.get(a.id)!);

  // From the inside to the outside: the size of each holder follows from what is in it.
  const sizes = new Map<string, Size>();
  const contents = new Map<string | undefined, { layout: GraphLayout; bounds: Rect }>();
  const place = (parent: string | undefined): Rect => {
    const { nodes, edges } = levels.get(parent)!;
    const layout = layoutFlat(
      { nodes: nodes.map((node) => ({ ...node, ...sizes.get(node.id) })), edges },
      options,
    );
    // A label without a width or a height has no place (`NaN`).
    const bounds = boundsOf(
      [...layout.nodes.values(), ...layout.labels.values()].filter(({ x }) => !Number.isNaN(x)),
    );
    contents.set(parent, { layout, bounds });
    return bounds;
  };
  for (const { id, width, height, padding = 0, heading = 0 } of holders) {
    const inside = place(id);
    sizes.set(id, {
      width: Math.max(width, inside.width + 2 * padding),
      height: Math.max(height, inside.height + heading + 2 * padding),
    });
  }
  const bounds = place(undefined);

  // From the outside to the inside: what is in a holder moves with it.
  const nodes = new Map<string, Rect>();
  const labels = new Map<string, Rect>();
  const move = (parent: string | undefined, by: Point): void => {
    const { layout } = contents.get(parent)!;
    const moved = ({ x, y, width, height }: Rect): Rect => ({
      x: x + by.x,
      y: y + by.y,
      width,
      height,
    });
    for (const [id, rect] of layout.nodes) nodes.set(id, moved(rect));
    for (const [id, rect] of layout.labels) labels.set(id, moved(rect));
  };
  move(undefined, { x: 0, y: 0 });
  for (const { id, padding = 0, heading = 0 } of [...holders].reverse()) {
    const corner = nodes.get(id)!;
    const inside = contents.get(id)!.bounds;
    move(id, {
      x: corner.x + padding - inside.x,
      y: corner.y + heading + padding - inside.y,
    });
  }

  // In the order of the graph.
  return {
    nodes: new Map(graph.nodes.map(({ id }) => [id, nodes.get(id)!])),
    labels: new Map(
      graph.edges.flatMap(({ id }) => {
        const rect = labels.get(id);
        return rect ? [[id, rect] as const] : [];
      }),
    ),
    bounds,
  };
}

function boundsOf(rects: readonly Rect[]): Rect {
  if (rects.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y, width, height } of rects) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + width);
    bottom = Math.max(bottom, y + height);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}
