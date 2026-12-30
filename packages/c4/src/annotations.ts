import type { AnnotationSupport } from '@gravionlabs/cartouche-format';
import type { C4Diagram } from './model';

/** The notes and frames of C4 diagrams, which may name elements and relations. */
export const c4DiagramAnnotations: AnnotationSupport<C4Diagram> = {
  list: ({ annotations = [] }) => annotations,
  replace(diagram, annotations) {
    if (annotations.length > 0) return { ...diagram, annotations };
    const { annotations: _, ...rest } = diagram;
    return rest;
  },
  targets: ({ elements, relations }) => [...elements, ...relations].map(({ id }) => id),
};
