import { annotationSupport } from '@gravionlabs/cartouche-format';
import type { ComponentDiagram } from './model';

/** The notes and frames of component diagrams, which may name elements and relations. */
export const componentDiagramAnnotations = annotationSupport<ComponentDiagram>(
  ({ elements, relations }) => [...elements, ...relations].map(({ id }) => id),
);
