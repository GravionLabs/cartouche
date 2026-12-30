import {
  annotationSection,
  escape,
  heading,
  paragraph,
  table,
  withLineNames,
} from '@gravionlabs/cartouche-drawing/markdown';
import type { ExportOptions } from '@gravionlabs/cartouche-format';
import { describeUseCaseDiagram } from './describe';
import type { UseCaseDiagram, UseCaseElement, UseCaseRelation } from './model';
import { systemsOf } from './systems';

/**
 * A documentation page of the diagram: its name and description, the picture, a table of the actors,
 * a table of the use cases of each system and of those in none, and a list of the generalizations. A
 * relation that none of these shows, such as an association of two actors, is in a table of its own,
 * which is there only if needed.
 *
 * The picture is referred to as `<baseName>.svg`, next to the page. This function and the Markdown
 * exporter do not write that file; whoever wants the picture has to draw it there.
 *
 * A relation that names no element shows the id marked as unknown.
 */
export function renderUseCaseDiagramMarkdown(
  diagram: UseCaseDiagram,
  { baseName }: ExportOptions,
): string {
  const { elements, relations } = diagram;
  const byId = new Map(elements.map((element) => [element.id, element]));
  const nameOf = (id: string) => byId.get(id)?.name ?? `${id} (unknown)`;
  const withLabel = (id: string, { label }: UseCaseRelation) =>
    `${escape(nameOf(id))}${label ? ` (${escape(label)})` : ''}`;
  const described = ({ description }: UseCaseElement) => escape(description ?? '');

  /** The relations that a row or the list shows. */
  const shown = new Set<UseCaseRelation>();

  /** The use cases an actor takes part in; an association may lead either way. */
  const takesPartIn = (actor: UseCaseElement) =>
    relations
      .flatMap((relation) => {
        const { kind, from, to } = relation;
        if (kind !== 'association') return [];
        const other = from === actor.id ? to : to === actor.id ? from : undefined;
        if (other === undefined) return [];
        const target = byId.get(other);
        if (target && target.type !== 'use-case') return [];
        shown.add(relation);
        return [withLabel(other, relation)];
      })
      .join(', ');

  const related = (useCase: UseCaseElement, kind: 'include' | 'extend') =>
    relations
      .filter((relation) => relation.kind === kind && relation.from === useCase.id)
      .map((relation) => {
        shown.add(relation);
        return withLabel(relation.to, relation);
      })
      .join(', ');

  const useCaseTable = (useCases: readonly UseCaseElement[]) =>
    table(
      ['Use case', 'Includes', 'Extends', 'Description'],
      useCases.map((e) => [
        escape(e.name),
        related(e, 'include'),
        related(e, 'extend'),
        described(e),
      ]),
    );

  const blocks = heading(diagram, baseName, describeUseCaseDiagram(diagram));

  blocks.push('## Actors');
  blocks.push(
    table(
      ['Actor', 'Stereotype', 'Takes part in', 'Description'],
      elements
        .filter(({ type }) => type === 'actor')
        .map((e) => [escape(e.name), escape(e.stereotype ?? ''), takesPartIn(e), described(e)]),
    ),
  );

  blocks.push('## Use cases');
  const systems = systemsOf(elements);
  for (const [system, useCases] of systems) {
    blocks.push(`### ${escape(system.name)}`);
    if (system.description) blocks.push(paragraph(system.description));
    blocks.push(useCaseTable(useCases));
  }
  const inSystem = new Set([...systems.values()].flat());
  const outside = elements.filter((e) => e.type === 'use-case' && !inSystem.has(e));
  if (systems.size === 0) blocks.push(useCaseTable(outside));
  else if (outside.length > 0) blocks.push('### In no system', useCaseTable(outside));

  blocks.push('## Generalizations');
  const generalizations = relations.filter(({ kind }) => kind === 'generalization');
  blocks.push(
    generalizations
      .map((relation) => {
        shown.add(relation);
        const { from, to, label } = relation;
        const line = `${nameOf(from)} is a ${nameOf(to)}${label ? ` (${label})` : ''}`;
        // On one line, and no name starts a list or a heading within the item.
        return `- ${paragraph(line.replace(/\s+/g, ' '))}`;
      })
      .join('\n') || 'None.',
  );

  const others = relations.filter((relation) => !shown.has(relation));
  if (others.length > 0) {
    blocks.push('## Other relations');
    blocks.push(
      table(
        ['From', 'Kind', 'To', 'Label'],
        others.map((r) => [
          escape(nameOf(r.from)),
          r.kind,
          escape(nameOf(r.to)),
          escape(r.label ?? ''),
        ]),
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
