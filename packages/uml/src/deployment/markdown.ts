import {
  annotationSection,
  escape,
  heading,
  table,
  withLineNames,
} from '@gravionlabs/cartouche-drawing/markdown';
import type { ExportOptions } from '@gravionlabs/cartouche-format';
import { describeDeploymentDiagram } from './describe';
import type { DeploymentDiagram } from './model';

/**
 * A documentation page of the diagram: its name and description, the picture, and a table of the
 * elements and one of the relations.
 *
 * The picture is referred to as `<baseName>.svg`, next to the page. This function and the Markdown
 * exporter do not write that file; whoever wants the picture has to draw it there.
 *
 * A relation or `parent` that names no element shows the id marked as unknown.
 */
export function renderDeploymentDiagramMarkdown(
  diagram: DeploymentDiagram,
  { baseName }: ExportOptions,
): string {
  const { elements, relations } = diagram;
  const byId = new Map(elements.map((element) => [element.id, element]));
  const named = (id: string) => {
    const element = byId.get(id);
    return element ? escape(element.name) : `${escape(id)} (unknown)`;
  };

  const blocks = heading(diagram, baseName, describeDeploymentDiagram(diagram));

  blocks.push('## Elements');
  blocks.push(
    table(
      ['Type', 'Name', 'Stereotype', 'Lies in', 'Description'],
      elements.map((e) => [
        e.type,
        escape(e.name),
        escape(e.stereotype ?? ''),
        e.parent === undefined ? '' : named(e.parent),
        escape(e.description ?? ''),
      ]),
    ),
  );

  blocks.push('## Relations');
  blocks.push(
    table(
      ['From', 'Kind', 'To', 'Label'],
      relations.map((r) => [named(r.from), r.kind, named(r.to), escape(r.label ?? '')]),
    ),
  );
  const names = withLineNames(
    elements.map((e) => [e.id, e.name] as const),
    relations,
    (r) => r.label,
  );
  blocks.push(...annotationSection(diagram.annotations, names));
  return `${blocks.join('\n\n')}\n`;
}
