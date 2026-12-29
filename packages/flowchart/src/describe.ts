import { count, sentence } from '@gravionlabs/cartouche-drawing';
import { nestingOf } from '@gravionlabs/cartouche-format';
import type { Flowchart, FlowchartLine, FlowchartShape } from './model';
import { shapeOf } from './size';

/** In one sentence how much is there. */
export function summarizeFlowchart(nodes: Flowchart['nodes'], lines: number): string {
  const groups = nodes.filter(({ type }) => type === 'group').length;
  const parts = [count(nodes.length - groups, 'node'), count(lines, 'line')];
  return sentence(parts, count(groups, 'group')) ?? 'An empty flowchart.';
}

const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

const SHAPE_NAMES: Readonly<Record<FlowchartShape, readonly [one: string, many?: string]>> = {
  process: ['process', 'processes'],
  decision: ['decision'],
  terminator: ['terminator'],
  'input-output': ['input or output', 'inputs or outputs'],
  database: ['database'],
  subprocess: ['subprocess', 'subprocesses'],
  circle: ['connector'],
};

/** A line as a sentence: `In stock? leads to Pack the goods: in stock.` */
function lineSentence({ arrow, text }: FlowchartLine, from: string, to: string): string {
  const said =
    arrow === 'both'
      ? `${from} and ${to} lead to each other`
      : arrow === 'none'
        ? `${from} is joined with ${to}`
        : `${from} leads to ${to}`;
  const line = `${said}${text?.trim() ? `: ${text}` : ''}`.replace(/\s+/g, ' ').trim();
  return /[.!?]$/.test(line) ? line : `${line}.`;
}

/**
 * What the flowchart shows: in one sentence how much is there, then one for each group that says
 * what lies in it, and one for each line. A line that names a node that does not exist is not there.
 */
export function describeFlowchart({ nodes, lines }: Flowchart): string {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const drawn = lines.filter(({ from, to }) => byId.has(from) && byId.has(to));
  const steps = nodes.filter(({ type }) => type === 'node');
  const shapes = Object.entries(SHAPE_NAMES).map(([shape, [one, many]]) =>
    count(steps.filter((node) => shapeOf(node) === shape).length, one, many),
  );
  const summary =
    sentence(
      [listed([...shapes, count(drawn.length, 'line')].filter(Boolean))],
      count(nodes.length - steps.length, 'group'),
    ) ?? 'An empty flowchart.';
  const { childrenOf } = nestingOf(nodes);
  const inside = nodes.flatMap(({ id, text }) => {
    const children = childrenOf.get(id);
    return children ? [`In ${text}: ${listed(children.map((child) => child.text))}.`] : [];
  });
  const connections = drawn.map((line) =>
    lineSentence(line, byId.get(line.from)!.text, byId.get(line.to)!.text),
  );
  return [summary, ...inside, ...connections].join(' ').replace(/\s+/g, ' ').trim();
}
