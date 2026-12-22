// Breaking cycles and giving every node its rank (network simplex). See index.ts for where this comes from.

import type { Link } from './graph';

export interface InputLink {
  readonly source: number;
  readonly target: number;
  readonly edge: number;
}

/**
 * Turns around the edges that close a cycle in a depth-first search. The turned ones come last, which the
 * later steps depend on. No edge may join a node to itself.
 */
export function acyclicLinks(nodes: number, edges: readonly InputLink[]): Link[] {
  const out = Array.from({ length: nodes }, (): InputLink[] => []);
  const entered = Array.from({ length: nodes }, () => false);
  for (const edge of edges) {
    out[edge.source].push(edge);
    entered[edge.target] = true;
  }
  const visited = Array.from({ length: nodes }, () => false);
  const onStack = Array.from({ length: nodes }, () => false);
  const turned = new Set<InputLink>();
  const found: InputLink[] = [];
  const visit = (v: number): void => {
    if (visited[v]) return;
    visited[v] = onStack[v] = true;
    for (const edge of out[v]) {
      if (onStack[edge.target]) {
        turned.add(edge);
        found.push(edge);
      } else visit(edge.target);
    }
    onStack[v] = false;
  };
  for (let v = 0; v < nodes; v++) if (!entered[v]) visit(v);
  for (let v = 0; v < nodes; v++) visit(v);
  return [
    ...edges
      .filter((e) => !turned.has(e))
      .map(({ source, target, edge }) => ({ from: source, to: target, reversed: false, edge })),
    ...found.map(({ source, target, edge }) => ({
      from: target,
      to: source,
      reversed: true,
      edge,
    })),
  ];
}

/** An edge of the graph that is ranked: parallel links are one. */
interface Constraint {
  readonly from: number;
  readonly to: number;
  weight: number;
  readonly minlen: number;
}

interface TreeEdge {
  readonly a: number;
  readonly b: number;
  cut: number;
}

/**
 * The rank of each node, with at least `minlen` ranks between the ends of a link and as little length of
 * links as possible. `numbered` says how many of the first nodes have a number as their id; their place in
 * the order of the nodes of the spanning tree differs.
 */
export function assignRanks(
  nodes: number,
  links: readonly Link[],
  minlen: number,
  numbered: number,
): number[] {
  // A root above everything holds the parts of the graph together.
  const root = nodes;
  const count = nodes + 1;
  const edges: Constraint[] = [];
  const into = Array.from({ length: count }, (): Constraint[] => []);
  const out = Array.from({ length: count }, (): Constraint[] => []);
  const between = new Map<number, Constraint>();
  const find = (from: number, to: number) => between.get(from * count + to);
  const add = (from: number, to: number, weight: number, length: number): void => {
    const known = find(from, to);
    if (known) {
      known.weight += weight;
      return;
    }
    const edge = { from, to, weight, minlen: length };
    between.set(from * count + to, edge);
    edges.push(edge);
    out[from].push(edge);
    into[to].push(edge);
  };
  for (const { from, to } of links) add(from, to, 1, minlen);
  for (let v = 0; v < nodes; v++) add(root, v, 0, 1);

  // As high above its successors as they allow.
  const rank = Array.from({ length: count }, () => 0);
  const ranked = Array.from({ length: count }, () => false);
  const longestPath = (v: number): number => {
    if (ranked[v]) return rank[v];
    ranked[v] = true;
    let least = Infinity;
    for (const edge of out[v]) least = Math.min(least, longestPath(edge.to) - edge.minlen);
    return (rank[v] = least === Infinity ? 0 : least);
  };
  longestPath(root);

  const slack = ({ from, to, minlen: length }: Constraint) => rank[to] - rank[from] - length;

  // A spanning tree of edges without slack.
  const inTree = Array.from({ length: count }, () => false);
  const members: number[] = [];
  const tree: TreeEdge[] = [];
  const join = (v: number): void => {
    inTree[v] = true;
    members.push(v);
  };
  /** The nodes of the tree: first those with a number as id, by it, then as they joined. */
  const treeNodes = () => [
    ...members.filter((v) => v < numbered).sort((a, b) => a - b),
    ...members.filter((v) => v >= numbered),
  ];
  const grow = (v: number): void => {
    for (const edge of [...into[v], ...out[v]]) {
      const w = v === edge.from ? edge.to : edge.from;
      if (!inTree[w] && !slack(edge)) {
        join(w);
        tree.push({ a: v, b: w, cut: 0 });
        grow(w);
      }
    }
  };
  join(0);
  for (;;) {
    for (const v of treeNodes()) grow(v);
    if (members.length === count) break;
    let nearest: Constraint | undefined;
    let least = Infinity;
    for (const edge of edges) {
      if (inTree[edge.from] !== inTree[edge.to] && slack(edge) < least) {
        least = slack(edge);
        nearest = edge;
      }
    }
    if (!nearest) break;
    const delta = inTree[nearest.from] ? least : -least;
    for (const v of members) rank[v] += delta;
  }

  const start = treeNodes()[0];
  const low = Array.from({ length: count }, () => 0);
  const lim = Array.from({ length: count }, () => 0);
  const parent = Array.from({ length: count }, () => -1);
  const up: (TreeEdge | undefined)[] = [];
  /** Numbers the subtrees and works out the cut values, from the leaves up. */
  const measure = (): void => {
    const next = Array.from({ length: count }, (): TreeEdge[] => []);
    for (const edge of tree) {
      next[edge.a].push(edge);
      next[edge.b].push(edge);
    }
    let number = 1;
    // A node the search has not reached yet is no child of anything.
    parent.fill(-1);
    const visit = (v: number, from: number): void => {
      low[v] = number;
      parent[v] = from;
      for (const edge of next[v]) {
        const w = edge.a === v ? edge.b : edge.a;
        if (w !== from) {
          up[w] = edge;
          visit(w, v);
        }
      }
      lim[v] = number++;
      if (from >= 0) up[v]!.cut = cutValue(v);
    };
    up[start] = undefined;
    visit(start, -1);
  };
  const cutValue = (child: number): number => {
    const above = parent[child];
    let edge = find(child, above);
    const childIsTail = edge !== undefined;
    edge ??= find(above, child)!;
    let value = edge.weight;
    const count = (e: Constraint, other: number, isOut: boolean): void => {
      if (other === above) return;
      const pointsToHead = isOut === childIsTail;
      value += pointsToHead ? e.weight : -e.weight;
      // An edge of the tree here leads to a child of this child.
      if (parent[other] === child) value += pointsToHead ? -up[other]!.cut : up[other]!.cut;
    };
    for (const e of into[child]) count(e, e.from, false);
    for (const e of out[child]) count(e, e.to, true);
    return value;
  };
  const isBelow = (v: number, top: number) => low[top] <= lim[v] && lim[v] <= lim[top];

  measure();
  for (;;) {
    const at = tree.findIndex(({ cut }) => cut < 0);
    if (at < 0) break;
    const { a, b } = tree[at];
    const [v, w] = find(a, b) ? [a, b] : [b, a];
    const flip = lim[v] > lim[w];
    const tail = flip ? w : v;
    let entering: Constraint | undefined;
    for (const edge of edges) {
      if (flip === isBelow(edge.from, tail) && flip !== isBelow(edge.to, tail)) {
        if (!entering || slack(edge) < slack(entering)) entering = edge;
      }
    }
    tree.splice(at, 1);
    tree.push({ a: entering!.from, b: entering!.to, cut: 0 });
    measure();
    // Every node follows its parent.
    const below = Array.from({ length: count }, (): number[] => []);
    for (let n = 0; n < count; n++) if (parent[n] >= 0) below[parent[n]].push(n);
    const follow = (n: number): void => {
      for (const child of below[n]) {
        const edge = find(child, n);
        rank[child] = rank[n] + (edge ? -edge.minlen : find(n, child)!.minlen);
        follow(child);
      }
    };
    follow(start);
  }
  rank.length = nodes;
  return rank;
}
