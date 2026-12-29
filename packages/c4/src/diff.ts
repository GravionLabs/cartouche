// What differs between two C4 diagrams: elements and relations are matched by their id.

import { diffNested, type NestedParts } from '@gravionlabs/cartouche-drawing';
import type { DiagramDiff, DiffOptions } from '@gravionlabs/cartouche-format';
import type { C4Diagram, C4Element, C4Relation } from './model';

export const C4_PARTS: NestedParts<C4Diagram, C4Element, C4Relation> = {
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
  elementFields: ({ type, name, external, technology, shape, description, color, parent }) => ({
    type,
    name,
    external,
    technology,
    shape,
    description,
    color,
    parent,
  }),
  linkFields: ({ from, to, text, technology }) => ({ from, to, text, technology }),
};

/** The {@link DiagramKind.diff} of C4 diagrams. */
export const diffC4Diagrams = (
  from: C4Diagram,
  to: C4Diagram,
  options?: DiffOptions,
): DiagramDiff => diffNested(C4_PARTS, from, to, options);
