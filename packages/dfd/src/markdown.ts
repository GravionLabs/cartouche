import {
  annotationSection,
  escape,
  paragraph,
  table,
  withLineNames,
} from '@gravionlabs/cartouche-drawing/markdown';
import { crossingsOf } from './crossings';
import type { DataFlow, DataFlowDiagram, DataFlowElementType } from './model';
import { holdsElements } from './rules';

/** The sections of the elements, in their order on the page. */
const SECTIONS: readonly (readonly [DataFlowElementType, string])[] = [
  ['external', 'External entities'],
  ['process', 'Processes'],
  ['store', 'Data stores'],
  ['boundary', 'Trust boundaries'],
];

/**
 * A documentation page of the diagram: its name and description, a table of the elements of each
 * type, one of all flows and one of the flows that cross a trust boundary. It has no picture.
 *
 * A flow or `parent` that names no element shows the id marked as unknown.
 */
export function renderDataFlowDiagramMarkdown(diagram: DataFlowDiagram): string {
  const { name, description, elements, flows } = diagram;
  const byId = new Map(elements.map((element) => [element.id, element]));
  const nameOf = (id: string) => escape(byId.get(id)?.name ?? `${id} (unknown)`);
  const boundaryOf = (parent: string | undefined) => {
    if (parent === undefined) return '';
    const holder = byId.get(parent);
    return holder && !holdsElements(holder.type)
      ? `${nameOf(parent)} (not a boundary)`
      : nameOf(parent);
  };
  const cells = ({ from, to, text, protocol }: DataFlow) => [
    nameOf(from),
    nameOf(to),
    escape(text ?? ''),
    escape(protocol ?? ''),
  ];

  const blocks = [`# ${escape(name)}`];
  if (description) blocks.push(paragraph(description));

  for (const [type, title] of SECTIONS) {
    blocks.push(`## ${title}`);
    blocks.push(
      table(
        ['Name', 'Boundary', 'Description'],
        elements
          .filter((element) => element.type === type)
          .map((e) => [escape(e.name), boundaryOf(e.parent), escape(e.description ?? '')]),
      ),
    );
  }

  const head = ['From', 'To', 'Text', 'Protocol'];
  blocks.push('## Flows', table(head, flows.map(cells)));

  const crossings = crossingsOf(diagram);
  const across = flows.flatMap((flow) => {
    const crossed = crossings.get(flow.id);
    if (!crossed) return [];
    return [[...cells(flow), crossed.map((boundary) => escape(boundary.name)).join(', ')]];
  });
  blocks.push(
    '## Flows across trust boundaries',
    across.length === 0
      ? 'No flow crosses a trust boundary.'
      : table([...head, 'Boundaries crossed'], across),
  );
  const names = withLineNames(
    elements.map((e) => [e.id, e.name] as const),
    flows,
    (flow) => flow.text,
  );
  blocks.push(...annotationSection(diagram.annotations, names));
  return `${blocks.join('\n\n')}\n`;
}
