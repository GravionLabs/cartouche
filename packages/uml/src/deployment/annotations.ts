import { annotationSupport } from '@gravionlabs/cartouche-format';
import type { DeploymentDiagram } from './model';

/** The notes and frames of deployment diagrams, which may name elements and relations. */
export const deploymentDiagramAnnotations = annotationSupport<DeploymentDiagram>(
  ({ elements, relations }) => [...elements, ...relations].map(({ id }) => id),
);
