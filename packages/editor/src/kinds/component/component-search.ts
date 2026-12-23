import type { ComponentDiagram } from '@gravionlabs/cartouche-uml';
import type { SearchableElement } from '../../documents/editor-kind';

/** Elements by name and stereotype, and relations between known elements by their label. */
export function searchableComponentElements(
  diagram: ComponentDiagram,
): readonly SearchableElement[] {
  const elements = new Set(diagram.elements.map(({ id }) => id));
  return [
    ...diagram.elements.map(({ id, name, stereotype }) => ({
      id,
      texts: stereotype === undefined ? [name] : [name, stereotype],
    })),
    ...diagram.relations.flatMap(({ id, from, to, label }) =>
      label && elements.has(from) && elements.has(to) ? [{ id, texts: [label] }] : [],
    ),
  ];
}
