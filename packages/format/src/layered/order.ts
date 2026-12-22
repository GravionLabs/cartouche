// The order of the nodes within their ranks, with few crossings (barycenter heuristic). See index.ts for where
// this comes from.

import { PASS, type Ranked, layerMatrix } from './graph';

interface Entry {
  readonly v: number;
  /** Its place among the nodes of the rank before the entries are turned around. */
  readonly i: number;
  /** The mean order of its neighbors in the rank looked at; none without neighbors. */
  readonly barycenter: number | undefined;
}

export function orderNodes(graph: Ranked): number[] {
  const { rank, below } = graph;
  const order = Array.from({ length: rank.length }, () => 0);
  let last = 0;
  for (const r of rank) last = Math.max(last, r);
  const ranks = Array.from({ length: last + 1 }, (): number[] => []);
  for (let v = 0; v < rank.length; v++) ranks[rank[v]].push(v);

  // First as a depth-first search from the top finds them.
  const initial = Array.from({ length: last + 1 }, (): number[] => []);
  const visited = Array.from({ length: rank.length }, () => false);
  const visit = (v: number): void => {
    if (visited[v]) return;
    visited[v] = true;
    initial[rank[v]].push(v);
    for (const w of below[v]) visit(w);
  };
  for (const nodes of ranks) for (const v of nodes) visit(v);
  const assign = (layers: readonly (readonly number[])[]): void => {
    for (const layer of layers) layer.forEach((v, i) => (order[v] = i));
  };
  assign(initial);

  // Sweep down and up in turn, until four sweeps have brought nothing better.
  let fewest = Infinity;
  let best: number[][] = [];
  for (let i = 0, since = 0; since < 4; ++i, ++since) {
    const down = i % 2 === 1;
    const biasRight = i % 4 >= 2;
    for (let step = down ? 1 : 0; step <= last; step++) {
      const r = down ? step : last - step;
      sortRank(graph, ranks[r], down ? graph.above : graph.below, order, biasRight);
    }
    const layers = layerMatrix(graph, order);
    const crossings = crossCount(graph, layers);
    if (crossings < fewest) {
      since = 0;
      fewest = crossings;
      best = layers.map((layer) => layer.slice());
    } else if (crossings === fewest) {
      best = layers.map((layer) => layer.slice());
    }
  }
  assign(best);
  return order;
}

/** Orders the nodes of one rank by where their neighbors are in the rank `next` leads to. */
function sortRank(
  graph: Ranked,
  nodes: readonly number[],
  next: readonly (readonly number[])[],
  order: number[],
  biasRight: boolean,
): void {
  let entries: Entry[] = nodes.map((v, i) => {
    const neighbors = next[v];
    let sum = 0;
    for (const u of neighbors) sum += order[u];
    return { v, i, barycenter: neighbors.length ? sum / neighbors.length : undefined };
  });
  entries.reverse();
  const reversed = takeReversed(graph, entries);
  if (reversed.size) {
    const taken = new Set(reversed.values());
    entries = entries.filter((entry) => !taken.has(entry));
  }

  const sortable = entries.filter((entry) => entry.barycenter !== undefined);
  // The one to be placed next is last.
  const unsortable = entries.filter((entry) => entry.barycenter === undefined);
  sortable.sort((a, b) => a.barycenter! - b.barycenter! || (biasRight ? b.i - a.i : a.i - b.i));
  // Each goes back next to the edge it runs against.
  for (const [v, entry] of reversed) {
    sortable.splice(sortable.findIndex((other) => other.v === v) + 1, 0, entry);
  }

  let place = 0;
  const unsorted = (): void => {
    while (unsortable.length && unsortable[unsortable.length - 1].i <= place) {
      order[unsortable.pop()!.v] = place++;
    }
  };
  unsorted();
  for (const { v } of sortable) {
    order[v] = place++;
    unsorted();
  }
}

/**
 * Of two edges between the same two nodes that pass a rank at the same barycenter, one is set aside and put
 * next to the other after sorting. By the node it goes next to.
 */
function takeReversed({ kind, link }: Ranked, entries: readonly Entry[]): Map<number, Entry> {
  const groups = new Map<string, Entry[]>();
  let twice = false;
  const keys = entries.map((entry) => {
    if (!entry.barycenter || kind[entry.v] !== PASS) return undefined;
    const { from, to } = link[entry.v]!;
    const key = `${entry.barycenter} ${from} ${to}`;
    const group = groups.get(key);
    if (group) {
      group.push(entry);
      twice = true;
    } else groups.set(key, [entry]);
    return key;
  });
  const reversed = new Map<number, Entry>();
  if (!twice) return reversed;

  const gone = new Set<Entry>();
  entries.forEach((entry, i) => {
    const key = keys[i];
    if (key === undefined || gone.has(entry)) return;
    const group = groups.get(key)!;
    for (let j = group.indexOf(entry) + 1; j < group.length; j++) {
      const other = group[j];
      if (gone.has(other)) continue;
      if (link[entry.v]!.reversed) {
        reversed.set(other.v, entry);
        gone.add(entry);
        break;
      }
      if (!reversed.has(entry.v)) {
        reversed.set(entry.v, other);
        gone.add(other);
      }
    }
  });
  return reversed;
}

function crossCount({ below }: Ranked, layers: readonly number[][]): number {
  const position: (number | undefined)[] = [];
  let crossings = 0;
  for (let i = 1; i < layers.length; i++) {
    const south = layers[i];
    south.forEach((v, at) => (position[v] = at));
    let first = 1;
    while (first < south.length) first <<= 1;
    // A tree of sums over the places of the lower layer.
    const tree = new Int32Array(2 * first - 1);
    first -= 1;
    layers[i - 1].forEach((v) => {
      const ends: number[] = [];
      for (const w of below[v]) {
        const at = position[w];
        if (at !== undefined) ends.push(at);
      }
      if (ends.length > 1) ends.sort((a, b) => a - b);
      for (const end of ends) {
        let index = end + first;
        tree[index]++;
        while (index > 0) {
          if (index % 2) crossings += tree[index + 1];
          index = (index - 1) >> 1;
          tree[index]++;
        }
      }
    });
    south.forEach((v) => (position[v] = undefined));
  }
  return crossings;
}
