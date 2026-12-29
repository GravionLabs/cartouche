import { count, sentence } from '@gravionlabs/cartouche-drawing';
import type { Flowchart } from './model';

/** In one sentence how much is there. */
export function summarizeFlowchart(nodes: Flowchart['nodes'], lines: number): string {
  const groups = nodes.filter(({ type }) => type === 'group').length;
  const parts = [count(nodes.length - groups, 'node'), count(lines, 'line')];
  return sentence(parts, count(groups, 'group')) ?? 'An empty flowchart.';
}

/**
 * What the picture of the flowchart shows: in one sentence how much is there, and then each line
 * with the texts of its ends. A line from or to a node that does not exist is not there.
 */
export function describeFlowchart({ nodes, lines }: Flowchart): string {
  const names = new Map(nodes.map(({ id, text }) => [id, text]));
  const drawn = lines.filter(({ from, to }) => names.has(from) && names.has(to));
  const summary = summarizeFlowchart(nodes, drawn.length);
  const each = drawn.map(({ from, to, text, arrow }) => {
    const joined = arrow === 'none' ? 'and' : arrow === 'both' ? 'and, both ways,' : 'to';
    return `From ${names.get(from)} ${joined} ${names.get(to)}${text ? `: ${text}` : ''}.`;
  });
  return [summary, ...each].join(' ').replace(/\s+/g, ' ').trim();
}
