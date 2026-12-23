import { escape, heading, table } from '@gravionlabs/cartouche-drawing/markdown';
import type { ExportOptions } from '@gravionlabs/cartouche-format';
import { describeActivityDiagram } from './describe';
import type { ActivityDiagram } from './model';

/**
 * A documentation page of the diagram: its name and description, the picture, a table of the nodes
 * and one of the flows.
 *
 * The picture is referred to as `<baseName>.svg`, next to the page. This function and the Markdown
 * exporter do not write that file; whoever wants the picture has to draw it there.
 *
 * A node without a name is shown by its type and id. A flow from or to an unknown node shows the id
 * marked as unknown.
 */
export function renderActivityDiagramMarkdown(
  diagram: ActivityDiagram,
  { baseName }: ExportOptions,
): string {
  const byId = new Map(diagram.nodes.map((node) => [node.id, node]));
  const named = (id: string) => {
    const node = byId.get(id);
    if (!node) return `${escape(id)} (unknown)`;
    return node.name ? escape(node.name) : `(${node.type} ${escape(id)})`;
  };

  const blocks = heading(diagram, baseName, describeActivityDiagram(diagram));

  blocks.push('## Nodes');
  blocks.push(
    table(
      ['Type', 'Name', 'Description'],
      diagram.nodes.map(({ id, type, name, description }) => [
        type,
        // The flows name a node without a name by its id, so the id is here to find it by.
        name ? escape(name) : `(${escape(id)})`,
        escape(description ?? ''),
      ]),
    ),
  );

  blocks.push('## Flows');
  blocks.push(
    table(
      ['From', 'To', 'Guard'],
      diagram.flows.map((flow) => [named(flow.from), named(flow.to), escape(flow.guard ?? '')]),
    ),
  );
  return `${blocks.join('\n\n')}\n`;
}
