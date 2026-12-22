// The coordinates of the nodes: ranks one below the other, and within a rank by Brandes and Köpf, "Fast and
// Simple Horizontal Coordinate Assignment". See index.ts for where this comes from.

import { REAL, type Ranked } from './graph';

export interface Separation {
  readonly node: number;
  readonly edge: number;
  readonly rank: number;
}

export function positionY(
  { height }: Ranked,
  layers: readonly number[][],
  rankSep: number,
): number[] {
  const y: number[] = [];
  let top = 0;
  for (const layer of layers) {
    let tallest = 0;
    layer.forEach((v) => (tallest = Math.max(tallest, height[v])));
    layer.forEach((v) => (y[v] = top + tallest / 2));
    top += tallest + rankSep;
  }
  return y;
}

export function positionX(
  graph: Ranked,
  layers: readonly number[][],
  separation: Separation,
): (number | undefined)[] {
  const count = graph.kind.length;
  const conflicts = findConflicts(graph, layers);
  /** Upwards and downwards, each from the left and from the right. */
  const alignments: (number | undefined)[][] = [];
  for (const downwards of [false, true]) {
    const vertical = downwards ? layers.slice().reverse() : layers;
    for (const fromRight of [false, true]) {
      const adjusted = fromRight
        ? vertical.map((layer) => layer.filter(() => true).reverse())
        : vertical;
      const root = align(graph, adjusted, conflicts, downwards ? graph.below : graph.above);
      const xs = compact(graph, adjusted, root, separation);
      if (fromRight) xs.forEach((x, v) => (xs[v] = -x!));
      alignments.push(xs);
    }
  }

  // All are moved to the narrowest one, from the left or from the right.
  let narrowest = alignments[0];
  let width = Infinity;
  for (const xs of alignments) {
    let min = Infinity;
    let max = -Infinity;
    xs.forEach((x, v) => {
      min = Math.min(x! - graph.width[v] / 2, min);
      max = Math.max(x! + graph.width[v] / 2, max);
    });
    if (max - min < width) {
      width = max - min;
      narrowest = xs;
    }
  }
  const least = extreme(narrowest, Math.min, Infinity);
  const most = extreme(narrowest, Math.max, -Infinity);
  alignments.forEach((xs, i) => {
    if (xs === narrowest) return;
    const delta =
      i % 2 === 0
        ? least - extreme(xs, Math.min, Infinity)
        : most - extreme(xs, Math.max, -Infinity);
    if (delta) xs.forEach((x, v) => (xs[v] = x! + delta));
  });

  const result = byNode(count);
  alignments[0].forEach((_, v) => {
    const [, a, b] = alignments.map((xs) => xs[v] ?? 0).sort((p, q) => p - q);
    result[v] = (a + b) / 2;
  });
  return result;
}

/**
 * A coordinate per node, with a hole for a node in no layer (one may lose its place in the ordering), which
 * `forEach` then leaves out, as dagre leaves out a key it never set.
 */
function byNode(count: number): (number | undefined)[] {
  const values: (number | undefined)[] = [];
  values.length = count;
  return values;
}

function extreme(
  xs: readonly (number | undefined)[],
  of: (a: number, b: number) => number,
  start: number,
): number {
  let result = start;
  xs.forEach((x) => (result = of(result, x!)));
  return result;
}

/** A pair of nodes, whichever way around. */
const pair = (v: number, w: number, count: number) => (v < w ? v * count + w : w * count + v);

/** The edges that cross the straight run of a long edge and so are not to be aligned. */
function findConflicts({ kind, above }: Ranked, layers: readonly number[][]): Set<number> {
  const conflicts = new Set<number>();
  const order: number[] = [];
  for (const layer of layers) layer.forEach((v, i) => (order[v] = i));
  for (let r = 1; r < layers.length; r++) {
    const layer = layers[r];
    let k0 = 0;
    let scanned = 0;
    const lastNode = layer[layer.length - 1];
    layer.forEach((v, i) => {
      const inner = kind[v] === REAL ? undefined : above[v].find((u) => kind[u] !== REAL);
      if (inner === undefined && v !== lastNode) return;
      const k1 = inner === undefined ? layers[r - 1].length : order[inner];
      layer.slice(scanned, i + 1).forEach((w) => {
        for (const u of above[w]) {
          if ((order[u] < k0 || k1 < order[u]) && !(kind[u] !== REAL && kind[w] !== REAL)) {
            conflicts.add(pair(u, w, kind.length));
          }
        }
      });
      scanned = i + 1;
      k0 = k1;
    });
  }
  return conflicts;
}

/** Puts each node into a block with the median of its neighbors, where nothing crosses; the block's first node. */
function align(
  { kind }: Ranked,
  layers: readonly number[][],
  conflicts: ReadonlySet<number>,
  neighbors: readonly (readonly number[])[],
): number[] {
  const count = kind.length;
  const root = Array.from({ length: count }, (_, v) => v);
  const aligned = root.slice();
  const position = Array.from({ length: count }, () => -1);
  for (const layer of layers) layer.forEach((v, i) => (position[v] = i));
  const at = (v: number) => Math.max(position[v], 0);

  for (const layer of layers) {
    let previous = -1;
    layer.forEach((v) => {
      let ws = neighbors[v];
      if (!ws.length) return;
      if (ws.length > 1) ws = ws.slice().sort((a, b) => at(a) - at(b));
      const middle = (ws.length - 1) / 2;
      for (let i = Math.floor(middle); i <= Math.ceil(middle); i++) {
        const w = ws[i];
        if (
          aligned[v] === v &&
          previous < position[w] &&
          !(conflicts.size && conflicts.has(pair(v, w, count)))
        ) {
          aligned[w] = v;
          aligned[v] = root[v] = root[w];
          previous = position[w];
        }
      }
    });
  }
  return root;
}

/** Places the blocks as close together as their nodes allow. */
function compact(
  { kind, width }: Ranked,
  layers: readonly number[][],
  root: readonly number[],
  { node, edge }: Separation,
): (number | undefined)[] {
  const count = kind.length;
  // The graph of the blocks: how far apart two that are neighbors somewhere have to be.
  const blocks = new Set<number>();
  const into: Map<number, number>[] = [];
  const out: Map<number, number>[] = [];
  const addBlock = (v: number): void => {
    if (blocks.has(v)) return;
    blocks.add(v);
    into[v] = new Map();
    out[v] = new Map();
  };
  const half = (v: number) => (kind[v] === REAL ? node : edge) / 2;
  for (const layer of layers) {
    let u: number | undefined;
    layer.forEach((v) => {
      addBlock(root[v]);
      if (u !== undefined) {
        let gap = width[v] / 2;
        gap += half(v);
        gap += half(u);
        gap += width[u] / 2;
        const known = out[root[u]].get(root[v]) || 0;
        const needed = Math.max(gap, known);
        out[root[u]].set(root[v], needed);
        into[root[v]].set(root[u], needed);
      }
      u = v;
    });
  }

  const xs = byNode(count);
  const pass = (next: readonly Map<number, number>[], place: (v: number) => void): void => {
    const stack = [...blocks];
    const visited = Array.from({ length: count }, () => false);
    while (stack.length) {
      const v = stack.pop()!;
      if (visited[v]) place(v);
      else {
        visited[v] = true;
        stack.push(v);
        for (const w of next[v].keys()) stack.push(w);
      }
    }
  };
  // As far left as possible, then pulled right where that leaves room.
  pass(into, (v) => {
    let x = 0;
    for (const [u, gap] of into[v]) x = Math.max(x, (xs[u] ?? 0) + gap);
    xs[v] = x;
  });
  pass(out, (v) => {
    let x = Infinity;
    for (const [w, gap] of out[v]) x = Math.min(x, (xs[w] ?? 0) - gap);
    if (x !== Infinity) xs[v] = Math.max(xs[v] ?? 0, x);
  });

  const result = byNode(count);
  for (const layer of layers) layer.forEach((v) => (result[v] = xs[root[v]] ?? 0));
  return result;
}
