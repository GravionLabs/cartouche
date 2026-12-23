// A large graph with nodes inside nodes for the benchmark, the same on every run.

import type { Graph, GraphNode } from '../layout';

/**
 * 200 nodes at 3 levels: 8 at the top, 4 inside each of them and 5 inside each of those; 1.3 edges per node
 * between random nodes.
 */
export function nestedGraph(): Graph {
  const nodes: GraphNode[] = [];
  const add = (id: string, parent?: string): void => {
    const node = { id, width: 120, height: 48, padding: 16, heading: 24 };
    nodes.push(parent === undefined ? node : { ...node, parent });
  };
  for (let a = 0; a < 8; a++) {
    add(`${a}-`);
    for (let b = 0; b < 4; b++) {
      add(`${a}-${b}`, `${a}-`);
      for (let c = 0; c < 5; c++) add(`${a}-${b}-${c}`, `${a}-${b}`);
    }
  }
  // Park and Miller's generator: `Math.random` would give another graph every time.
  let seed = 1;
  const any = (): string => {
    seed = (seed * 48271) % 2147483647;
    return nodes[seed % nodes.length]!.id;
  };
  const edges = Array.from({ length: Math.round(nodes.length * 1.3) }, (_, i) => ({
    id: `e${i}`,
    source: any(),
    target: any(),
  }));
  return { nodes, edges };
}
