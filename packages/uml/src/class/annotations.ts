import { annotationSupport } from '@gravionlabs/cartouche-format';
import type { ClassDiagram } from './model';

/** The notes and frames of class diagrams, which may name packages, classes and relations. */
export const classDiagramAnnotations = annotationSupport<ClassDiagram>(
  ({ packages, classes, relations }) => [...packages, ...classes, ...relations].map(({ id }) => id),
);
