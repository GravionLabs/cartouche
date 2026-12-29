// What differs between two deployment diagrams: elements and relations are matched by their id.

import { diffNested, type NestedParts } from '@gravionlabs/cartouche-drawing';
import type { DiagramDiff, DiffOptions } from '@gravionlabs/cartouche-format';
import type { DeploymentDiagram, DeploymentElement, DeploymentRelation } from './model';

export const DEPLOYMENT_PARTS: NestedParts<
  DeploymentDiagram,
  DeploymentElement,
  DeploymentRelation
> = {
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

/** The {@link DiagramKind.diff} of deployment diagrams. */
export const diffDeploymentDiagrams = (
  from: DeploymentDiagram,
  to: DeploymentDiagram,
  options?: DiffOptions,
): DiagramDiff => diffNested(DEPLOYMENT_PARTS, from, to, options);
