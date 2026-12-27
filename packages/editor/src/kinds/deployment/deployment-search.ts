import type { DeploymentDiagram } from '@gravionlabs/cartouche-uml';
import type { SearchableElement } from '../../documents/editor-kind';

/** Elements by name, stereotype and description, and relations between known elements by their label. */
export function searchableDeploymentElements(
  diagram: DeploymentDiagram,
): readonly SearchableElement[] {
  const elements = new Set(diagram.elements.map(({ id }) => id));
  return [
    ...diagram.elements.map(({ id, name, stereotype, description }) => ({
      id,
      texts: [name, stereotype, description].filter((text) => text !== undefined),
    })),
    ...diagram.relations.flatMap(({ id, from, to, label }) =>
      label && elements.has(from) && elements.has(to) ? [{ id, texts: [label] }] : [],
    ),
  ];
}
