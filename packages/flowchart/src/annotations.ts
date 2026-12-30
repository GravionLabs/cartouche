import type { AnnotationSupport } from '@gravionlabs/cartouche-format';
import type { Flowchart } from './model';

/** The notes and frames of flowcharts, which may name nodes, groups and lines. */
export const flowchartAnnotations: AnnotationSupport<Flowchart> = {
  list: ({ annotations = [] }) => annotations,
  replace(flowchart, annotations) {
    if (annotations.length > 0) return { ...flowchart, annotations };
    const { annotations: _, ...rest } = flowchart;
    return rest;
  },
  targets: ({ nodes, lines }) => [...nodes, ...lines].map(({ id }) => id),
};
