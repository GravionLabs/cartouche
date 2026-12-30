import { namesOf, type NameOf } from '@gravionlabs/cartouche-drawing';
import { annotationSupport } from '@gravionlabs/cartouche-format';
import type { DeploymentDiagram } from './model';

/** The notes and frames of deployment diagrams, which may name elements and relations. */
export const deploymentDiagramAnnotations = annotationSupport<DeploymentDiagram>(
  ({ elements, relations }) => [...elements, ...relations].map(({ id }) => id),
);

/** What the comments of the text exports call the elements that notes and frames name. */
export const deploymentDiagramNameOf = ({ elements, relations }: DeploymentDiagram): NameOf =>
  namesOf(elements, relations);
