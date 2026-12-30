import {
  annotationSection,
  escape,
  heading,
  table,
  withLineNames,
} from '@gravionlabs/cartouche-drawing/markdown';
import { summarizeFlowchart } from './describe';
import type { Flowchart, FlowchartNode } from './model';

/**
 * A documentation page of the flowchart: its name and description, the picture `<baseName>.svg` and
 * a table of the nodes and of the lines.
 *
 * A `from`, `to` or `parent` that names nothing shows the id marked as unknown.
 */
export function renderFlowchartMarkdown(flowchart: Flowchart, baseName: string): string {
  const { nodes, lines } = flowchart;
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const nameOf = (id: string) => escape(byId.get(id)?.text ?? `${id} (unknown)`);
  const groupOf = ({ parent }: FlowchartNode) => {
    if (parent === undefined) return '';
    const holder = byId.get(parent);
    return `${nameOf(parent)}${holder && holder.type !== 'group' ? ' (no group)' : ''}`;
  };

  const blocks = heading(flowchart, baseName, summarizeFlowchart(nodes, lines.length));
  blocks.push('## Nodes');
  blocks.push(
    table(
      ['Text', 'Shape', 'Group'],
      nodes.map((n) => [
        escape(n.text),
        n.type === 'group' ? 'group' : (n.shape ?? 'process'),
        groupOf(n),
      ]),
    ),
  );
  blocks.push('## Lines');
  blocks.push(
    table(
      ['From', 'To', 'Text', 'Style', 'Arrow'],
      lines.map((l) => [
        nameOf(l.from),
        nameOf(l.to),
        escape(l.text ?? ''),
        l.style ?? 'solid',
        l.arrow ?? 'end',
      ]),
    ),
  );
  const names = withLineNames(
    nodes.map((n) => [n.id, n.text] as const),
    lines,
    (line) => line.text,
  );
  blocks.push(...annotationSection(flowchart.annotations, names));
  return `${blocks.join('\n\n')}\n`;
}
