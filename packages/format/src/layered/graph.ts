// What the steps of the layered layout share. Nodes and edges are numbers, so that the steps look them up in
// arrays; see index.ts for where this comes from.

/** An edge of the input graph that does not join a node to itself, turned so that the graph has no cycle. */
export interface Link {
  readonly from: number;
  readonly to: number;
  /** Turned around: it runs from the target of the input edge to its source. */
  readonly reversed: boolean;
  /** Its number in the input. */
  readonly edge: number;
}

export const REAL = 0;
/** A node where a long edge passes a rank. */
export const PASS = 1;
/** Such a node that also carries the label of its edge. */
export const LABEL = 2;
/** The room for an edge of a node to itself, beside that node. */
export const SELF = 3;

/**
 * The graph cut into ranks: the nodes of the input first, then the dummy nodes of the long edges. Every edge
 * joins two neighboring ranks.
 */
export interface Ranked {
  readonly rank: number[];
  readonly width: number[];
  readonly height: number[];
  readonly kind: number[];
  /** The neighbors in the rank above and in the rank below. */
  readonly above: number[][];
  readonly below: number[][];
  /** The link a dummy node of a long edge belongs to. */
  readonly link: (Link | undefined)[];
}

export function addNode(
  graph: Ranked,
  kind: number,
  rank: number,
  width: number,
  height: number,
  link?: Link,
): number {
  graph.kind.push(kind);
  graph.rank.push(rank);
  graph.width.push(width);
  graph.height.push(height);
  graph.above.push([]);
  graph.below.push([]);
  graph.link.push(link);
  return graph.kind.length - 1;
}

/** The nodes of each rank by their order. */
export function layerMatrix({ rank }: Ranked, order: readonly number[]): number[][] {
  let last = -1;
  for (const r of rank) last = Math.max(last, r);
  const layers = Array.from({ length: last + 1 }, (): number[] => []);
  for (let v = 0; v < rank.length; v++) layers[rank[v]][order[v]] = v;
  return layers;
}
