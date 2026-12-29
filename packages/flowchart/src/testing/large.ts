// A large flowchart for the benchmarks, the same on every run.

import {
  FLOWCHART_KIND,
  FLOWCHART_SHAPES,
  FLOWCHART_VERSION,
  type Flowchart,
  type FlowchartLine,
  type FlowchartNode,
} from '../model';

/**
 * `count` nodes in blocks of ten, a group with six of them and three outside, of every shape, with
 * 1.3 lines per node of every style and arrow, every other one with a text.
 */
export function largeFlowchart(count: number): Flowchart {
  const nodes = Array.from({ length: count }, (_, i): FlowchartNode => {
    if (i % 10 === 0) return { id: `n${i}`, type: 'group', text: `Phase ${i / 10}` };
    const shape = FLOWCHART_SHAPES[i % FLOWCHART_SHAPES.length]!;
    return {
      id: `n${i}`,
      type: 'node',
      ...(shape === 'process' ? {} : { shape }),
      text: `Step ${i}: check the order`,
      ...(i % 10 <= 6 ? { parent: `n${i - (i % 10)}` } : {}),
    };
  });
  // Only between nodes that are no group, so that no line leads into its own.
  const steps = nodes.filter((n) => n.type === 'node');
  const lines = Array.from({ length: Math.round(count * 1.3) }, (_, i): FlowchartLine => {
    const style = ([undefined, 'dotted', 'thick'] as const)[i % 3];
    const arrow = ([undefined, undefined, undefined, 'both', 'none'] as const)[i % 5];
    return {
      id: `l${i}`,
      from: steps[(i * 7) % steps.length]!.id,
      to: steps[(i * 13 + 5) % steps.length]!.id,
      ...(i % 2 === 0 ? { text: `answer ${i}` } : {}),
      ...(style ? { style } : {}),
      ...(arrow ? { arrow } : {}),
    };
  });
  return { kind: FLOWCHART_KIND, version: FLOWCHART_VERSION, name: 'Large', nodes, lines };
}
