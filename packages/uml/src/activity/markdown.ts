import {
  annotationSection,
  escape,
  heading,
  table,
  withLineNames,
} from '@gravionlabs/cartouche-drawing/markdown';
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
 * A node without a name is shown by its type and id. In a diagram with lanes the table of the nodes
 * names the lane of each. A flow from or to an unknown node, and an unknown lane, show the id marked
 * as unknown.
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

  const lanes = new Map(diagram.lanes?.map(({ id, name }) => [id, name]));
  const laneOf = (id: string | undefined) => {
    if (id === undefined) return '';
    const name = lanes.get(id);
    return name === undefined ? `${escape(id)} (unknown)` : escape(name);
  };
  // A column only for a diagram with lanes, so that the page of one without stays as it was.
  const laneColumn = (cell: string) => (lanes.size > 0 ? [cell] : []);

  const blocks = heading(diagram, baseName, describeActivityDiagram(diagram));

  blocks.push('## Nodes');
  blocks.push(
    table(
      ['Type', 'Name', ...laneColumn('Lane'), 'Description'],
      diagram.nodes.map(({ id, type, name, description, lane }) => [
        type,
        // The flows name a node without a name by its id, so the id is here to find it by.
        name ? escape(name) : `(${escape(id)})`,
        ...laneColumn(laneOf(lane)),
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
  const names = withLineNames(
    [
      ...(diagram.lanes ?? []).map((lane) => [lane.id, lane.name] as const),
      // As the flows name them.
      ...diagram.nodes.map((n) => [n.id, n.name || `(${n.type} ${n.id})`] as const),
    ],
    diagram.flows,
  );
  blocks.push(...annotationSection(diagram.annotations, names));
  return `${blocks.join('\n\n')}\n`;
}
