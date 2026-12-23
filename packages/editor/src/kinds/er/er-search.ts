import type { ErDiagram } from '@gravionlabs/cartouche-er';
import type { SearchableElement } from '../../documents/editor-kind';

/**
 * Entities by name and by those of their attributes, and relationships between entities of the
 * diagram by their label.
 */
export function searchableErElements(diagram: ErDiagram): readonly SearchableElement[] {
  const entities = new Set(diagram.entities.map(({ id }) => id));
  return [
    ...diagram.entities.map(({ id, name, attributes }) => ({
      id,
      texts: [name, ...attributes.map((attribute) => attribute.name)],
    })),
    ...diagram.relationships.flatMap(({ id, from, to, label }) =>
      label && entities.has(from) && entities.has(to) ? [{ id, texts: [label] }] : [],
    ),
  ];
}
