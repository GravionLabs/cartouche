// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// packages/core/src/layout.ts at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import { type Direction, SPACING_GAPS, type Spacing } from './direction';
import { layeredLayout } from './layered';
import type { Point, Rect, Size } from './point';

export interface GraphNode extends Size {
  readonly id: string;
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
  /** By node id. */
  readonly nodes: ReadonlyMap<string, Rect>;
  /** By edge id, for the edges that asked for room for a label. */
  readonly labels: ReadonlyMap<string, Rect>;
  /** The smallest rectangle around all nodes and labels. */
  readonly bounds: Rect;
}

/**
 * Places the nodes of a directed graph in layers (as dagre does, see `layered/`). The same graph gives the
 * same result. Every edge must join two nodes of the graph, and ids must be unique.
 */
export function layoutGraph(graph: Graph, options: LayoutOptions = {}): GraphLayout {
  const gaps = SPACING_GAPS[options.spacing ?? 'normal'];
  const index = new Map(graph.nodes.map(({ id }, i) => [id, i]));
  const placed = layeredLayout(
    graph.nodes,
    // A multigraph: several edges between the same two nodes are separate edges.
    graph.edges.map(({ id, source, target, label }) => {
      const from = index.get(source);
      const to = index.get(target);
      if (from === undefined || to === undefined) {
        throw new Error(`The edge "${id}" joins a node that is not in the graph`);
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
