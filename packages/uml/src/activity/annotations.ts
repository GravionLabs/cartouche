import type { AnnotationSupport } from '@gravionlabs/cartouche-format';
import type { ActivityDiagram } from './model';

/** The notes and frames of activity diagrams, which may name lanes, nodes and flows. */
export const activityDiagramAnnotations: AnnotationSupport<ActivityDiagram> = {
  list: ({ annotations = [] }) => annotations,
  replace(diagram, annotations) {
    if (annotations.length > 0) return { ...diagram, annotations };
    const { annotations: _, ...rest } = diagram;
    return rest;
  },
  targets: ({ lanes = [], nodes, flows }) => [...lanes, ...nodes, ...flows].map(({ id }) => id),
};
