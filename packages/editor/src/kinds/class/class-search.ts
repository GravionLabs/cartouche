import type { ClassDiagram } from '@gravionlabs/cartouche-uml';
import type { SearchableElement } from '../../documents/editor-kind';

/**
 * Packages by name and description; classes by name, stereotype, values, notes, attributes with their
 * types and methods with their parameters and return types; and relations between classes of the
 * diagram by their label.
 */
export function searchableClassElements(diagram: ClassDiagram): readonly SearchableElement[] {
  const classes = new Set(diagram.classes.map(({ id }) => id));
  return [
    ...diagram.packages.map(({ id, name, description = '' }) => ({
      id,
      texts: [name, description],
    })),
    ...diagram.classes.map(
      ({ id, name, stereotype = '', values = [], notes = [], attributes, methods }) => ({
        id,
        texts: [
          name,
          stereotype,
          ...values,
          ...notes,
          ...attributes.flatMap((attribute) => [attribute.name, attribute.type]),
          ...methods.flatMap((method) => [method.name, method.params, method.returns]),
        ],
      }),
    ),
    ...diagram.relations.flatMap(({ id, from, to, label }) =>
      label && classes.has(from) && classes.has(to) ? [{ id, texts: [label] }] : [],
    ),
  ];
}
