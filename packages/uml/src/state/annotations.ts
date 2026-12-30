import type { AnnotationSupport } from '@gravionlabs/cartouche-format';
import type { StateDiagram } from './model';

/** The notes and frames of state diagrams, which may name states and transitions. */
export const stateDiagramAnnotations: AnnotationSupport<StateDiagram> = {
  list: ({ annotations = [] }) => annotations,
  replace(diagram, annotations) {
    if (annotations.length > 0) return { ...diagram, annotations };
    const { annotations: _, ...rest } = diagram;
    return rest;
  },
  targets: ({ states, transitions }) => [...states, ...transitions].map(({ id }) => id),
};
