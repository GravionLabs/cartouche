// A large flowchart for the benchmark, the same on every run.

import {
  FLOWCHART_KIND,
  FLOWCHART_SHAPES,
  FLOWCHART_VERSION,
  type Flowchart,
  type FlowchartLine,
  type FlowchartNode,
} from '../model';

/**
 * Blocks of ten: a group of six nodes and three nodes outside, of all shapes; 1.3 lines per node,
 * each to a node close by and some of them back, every other one with a text, no positions.
 */
export function largeFlowchart(size: number): Flowchart {
  const nodes: FlowchartNode[] = [];
  for (let block = 0; nodes.length < size; block++) {
    nodes.push({ id: `g${block}`, type: 'group', text: `Group ${block}` });
    for (let i = 0; i < 9; i++) {
      const shape = FLOWCHART_SHAPES[(block + i) % FLOWCHART_SHAPES.length]!;
      nodes.push({
        id: `n${block}-${i}`,
        type: 'node',
        text: `Step ${block}.${i}`,
        ...(shape === 'process' ? {} : { shape }),
        ...(i < 6 ? { parent: `g${block}` } : {}),
      });
    }
  }
  nodes.length = size;
  // Park and Miller's generator: `Math.random` would give another diagram every time.
  let seed = 1;
  const next = (below: number): number => {
    seed = (seed * 48271) % 2147483647;
    return seed % below;
  };
  const steps = nodes.filter(({ type }) => type === 'node');
  const lines = Array.from({ length: Math.round(size * 1.3) }, (_, i): FlowchartLine => {
    const from = i % steps.length;
    const to = Math.max(0, Math.min(steps.length - 1, from + next(14) - 3));
    return {
      id: `l${i}`,
      from: steps[from]!.id,
      to: steps[to]!.id,
      ...(i % 2 === 0 ? { text: 'yes' } : {}),
    };
  });
  return { kind: FLOWCHART_KIND, version: FLOWCHART_VERSION, name: 'Large', nodes, lines };
}
