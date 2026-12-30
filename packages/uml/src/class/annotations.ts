import type { AnnotationSupport } from '@gravionlabs/cartouche-format';
import type { ClassDiagram } from './model';

/** The notes and frames of class diagrams, which may name packages, classes and relations. */
export const classDiagramAnnotations: AnnotationSupport<ClassDiagram> = {
  list: ({ annotations = [] }) => annotations,
  replace(diagram, annotations) {
    if (annotations.length > 0) return { ...diagram, annotations };
    const { annotations: _, ...rest } = diagram;
    return rest;
  },
  targets: ({ packages, classes, relations }) =>
    [...packages, ...classes, ...relations].map(({ id }) => id),
};
