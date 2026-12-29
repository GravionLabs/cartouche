// What differs between two component diagrams: elements and relations are matched by their id.

import { diffNested, type NestedParts } from '@gravionlabs/cartouche-drawing';
import type { DiagramDiff, DiffOptions } from '@gravionlabs/cartouche-format';
import type { ComponentDiagram, ComponentElement, ComponentRelation } from './model';

export const COMPONENT_PARTS: NestedParts<ComponentDiagram, ComponentElement, ComponentRelation> = {
  element: ({ type }) => type,
  link: 'relation',
  elements: ({ elements }) => elements,
  links: ({ relations }) => relations,
  diagramFields: ({ name, description, direction, spacing }) => ({
    name,
    description,
    direction,
    spacing,
  }),
  elementFields: ({ type, name, stereotype, description, color, parent }) => ({
    type,
    name,
    stereotype,
    description,
    color,
    parent,
  }),
  linkFields: ({ kind, from, to, label }) => ({ kind, from, to, label }),
};

/** The {@link DiagramKind.diff} of component diagrams. */
export const diffComponentDiagrams = (
  from: ComponentDiagram,
  to: ComponentDiagram,
  options?: DiffOptions,
): DiagramDiff => diffNested(COMPONENT_PARTS, from, to, options);
