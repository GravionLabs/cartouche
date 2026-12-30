import {
  annotationSection,
  escape,
  paragraph,
  table,
} from '@gravionlabs/cartouche-drawing/markdown';
import { relationSentence } from './describe';
import type { C4Diagram } from './model';

/**
 * A documentation page of the diagram: its name and description, a table of the elements and the
 * relations as sentences. It has no picture.
 *
 * A relation or `parent` that names no element shows the id marked as unknown.
 */
export function renderC4DiagramMarkdown(diagram: C4Diagram): string {
  const { name, description, elements, relations } = diagram;
  const byId = new Map(elements.map((element) => [element.id, element]));
  const nameOf = (id: string) => byId.get(id)?.name ?? `${id} (unknown)`;

  const blocks = [`# ${escape(name)}`];
  if (description) blocks.push(paragraph(description));

  blocks.push('## Elements');
  blocks.push(
    table(
      ['Name', 'Type', 'Technology', 'External', 'Boundary', 'Description'],
      elements.map((e) => [
        escape(e.name),
        e.shape ? `${e.type} (${e.shape})` : e.type,
        escape(e.technology ?? ''),
        e.external ? 'yes' : 'no',
        e.parent === undefined ? '' : escape(nameOf(e.parent)),
        escape(e.description ?? ''),
      ]),
    ),
  );

  blocks.push('## Relations');
  blocks.push(
    relations.length === 0
      ? 'None.'
      : relations
          // `paragraph` also keeps a name from starting a list or a heading within the item.
          .map((r) => `- ${paragraph(relationSentence(r, nameOf(r.from), nameOf(r.to)))}`)
          .join('\n'),
  );
  const names = new Map([
    ...elements.map((e) => [e.id, e.name] as const),
    ...relations.map(
      (r) =>
        [
          r.id,
          // Without a text, the sentence that the page says of the relation.
          r.text?.trim() || relationSentence(r, nameOf(r.from), nameOf(r.to)).replace(/\.$/, ''),
        ] as const,
    ),
  ]);
  blocks.push(...annotationSection(diagram.annotations, names));
  return `${blocks.join('\n\n')}\n`;
}
