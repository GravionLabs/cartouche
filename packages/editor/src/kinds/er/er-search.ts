import type { ErDiagram } from '@gravionlabs/cartouche-er';
import type { SearchableElement } from '../../documents/editor-kind';

/**
 * Entities by name, description and the names and types of their attributes, and relationships
 * between entities of the diagram by their label.
 */
export function searchableErElements(diagram: ErDiagram): readonly SearchableElement[] {
  const entities = new Set(diagram.entities.map(({ id }) => id));
  return [
    ...diagram.entities.map(({ id, name, description = '', attributes }) => ({
      id,
      texts: [
        name,
        description,
        ...attributes.flatMap((attribute) => [attribute.name, attribute.type]),
      ],
    })),
    ...diagram.relationships.flatMap(({ id, from, to, label }) =>
      label && entities.has(from) && entities.has(to) ? [{ id, texts: [label] }] : [],
    ),
  ];
}
