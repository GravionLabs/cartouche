// What differs between two use case diagrams: actors, use cases, systems and relations are matched by
// their id.

import { diffNested, type NestedParts } from '@gravionlabs/cartouche-drawing';
import type { DiagramDiff, DiffOptions } from '@gravionlabs/cartouche-format';
import type { UseCaseDiagram, UseCaseElement, UseCaseRelation } from './model';

export const USE_CASE_PARTS: NestedParts<UseCaseDiagram, UseCaseElement, UseCaseRelation> = {
  element: ({ type }) => (type === 'use-case' ? 'use case' : type),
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

/** The {@link DiagramKind.diff} of use case diagrams. */
export const diffUseCaseDiagrams = (
  from: UseCaseDiagram,
  to: UseCaseDiagram,
  options?: DiffOptions,
): DiagramDiff => diffNested(USE_CASE_PARTS, from, to, options);
