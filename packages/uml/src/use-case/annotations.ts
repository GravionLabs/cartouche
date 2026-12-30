import { annotationSupport } from '@gravionlabs/cartouche-format';
import type { UseCaseDiagram } from './model';

/** The notes and frames of use case diagrams, which may name elements and relations. */
export const useCaseDiagramAnnotations = annotationSupport<UseCaseDiagram>(
  ({ elements, relations }) => [...elements, ...relations].map(({ id }) => id),
);
