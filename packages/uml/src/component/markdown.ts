import {
  annotationSection,
  escape,
  heading,
  table,
  withLineNames,
} from '@gravionlabs/cartouche-drawing/markdown';
import type { ExportOptions } from '@gravionlabs/cartouche-format';
import { describeComponentDiagram } from './describe';
import type { ComponentDiagram, ComponentElement, ComponentRelation } from './model';

/**
 * A documentation page of the diagram: its name and description, the picture, and tables of the
 * packages, components, interfaces and dependencies. A `provides` or `requires` that does not lead
 * from a component to an interface is in a table of its own, which is there only if needed.
 *
 * The picture is referred to as `<baseName>.svg`, next to the page. This function and the Markdown
 * exporter do not write that file; whoever wants the picture has to draw it there.
 *
 * A relation or `parent` that names no element shows the id marked as unknown.
 */
export function renderComponentDiagramMarkdown(
  diagram: ComponentDiagram,
  { baseName }: ExportOptions,
): string {
  const { elements, relations } = diagram;
  const byId = new Map(elements.map((element) => [element.id, element]));
  const named = (id: string) => {
    const element = byId.get(id);
    return element ? escape(element.name) : `${escape(id)} (unknown)`;
  };
  const liesIn = ({ parent }: ComponentElement) => (parent === undefined ? '' : named(parent));
  const ofType = (type: ComponentElement['type']) => elements.filter((e) => e.type === type);
  const described = ({ description }: ComponentElement) => escape(description ?? '');

  /** Whether the relation is shown in the row of the component it starts at. */
  const inComponents = ({ kind, from, to }: ComponentRelation) => {
    const target = byId.get(to);
    return (
      kind !== 'depends-on' &&
      byId.get(from)?.type === 'component' &&
      (!target || target.type === 'interface')
    );
  };
  const interfaces = (component: ComponentElement, kind: ComponentRelation['kind']) =>
    relations
      .filter((r) => r.from === component.id && r.kind === kind && inComponents(r))
      .map((r) => `${named(r.to)}${r.label ? ` (${escape(r.label)})` : ''}`)
      .join(', ');

  const blocks = heading(diagram, baseName, describeComponentDiagram(diagram));

  blocks.push('## Packages');
  blocks.push(
    table(
      ['Package', 'Lies in', 'Description'],
      ofType('package').map((e) => [escape(e.name), liesIn(e), described(e)]),
    ),
  );

  blocks.push('## Components');
  blocks.push(
    table(
      ['Component', 'Stereotype', 'Lies in', 'Provides', 'Requires', 'Description'],
      ofType('component').map((e) => [
        escape(e.name),
        escape(e.stereotype ?? ''),
        liesIn(e),
        interfaces(e, 'provides'),
        interfaces(e, 'requires'),
        described(e),
      ]),
    ),
  );

  blocks.push('## Interfaces');
  blocks.push(
    table(
      ['Interface', 'Lies in', 'Description'],
      ofType('interface').map((e) => [escape(e.name), liesIn(e), described(e)]),
    ),
  );

  blocks.push('## Dependencies');
  blocks.push(
    table(
      ['From', 'To', 'Label'],
      relations
        .filter(({ kind }) => kind === 'depends-on')
        .map((r) => [named(r.from), named(r.to), escape(r.label ?? '')]),
    ),
  );

  const others = relations.filter((r) => r.kind !== 'depends-on' && !inComponents(r));
  if (others.length > 0) {
    blocks.push('## Other relations');
    blocks.push(
      table(
        ['From', 'Kind', 'To', 'Label'],
        others.map((r) => [named(r.from), r.kind, named(r.to), escape(r.label ?? '')]),
      ),
    );
  }
  const names = withLineNames(
    elements.map((e) => [e.id, e.name] as const),
    relations,
    (r) => r.label,
  );
  blocks.push(...annotationSection(diagram.annotations, names));
  return `${blocks.join('\n\n')}\n`;
}
