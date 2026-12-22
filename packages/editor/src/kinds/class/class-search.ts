import type { ClassDiagram } from '@gravionlabs/cartouche-uml';
import type { SearchableElement } from '../../documents/editor-kind';

/**
 * Packages and classes by name, classes also by their values, attributes and methods, and relations
 * between classes of the diagram by their label.
 */
export function searchableClassElements(diagram: ClassDiagram): readonly SearchableElement[] {
  const classes = new Set(diagram.classes.map(({ id }) => id));
  return [
    ...diagram.packages.map(({ id, name }) => ({ id, texts: [name] })),
    ...diagram.classes.map(({ id, name, values = [], attributes, methods }) => ({
      id,
      texts: [name, ...values, ...[...attributes, ...methods].map((member) => member.name)],
    })),
    ...diagram.relations.flatMap(({ id, from, to, label }) =>
      label && classes.has(from) && classes.has(to) ? [{ id, texts: [label] }] : [],
    ),
  ];
}
