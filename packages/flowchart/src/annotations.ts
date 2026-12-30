import { namesOf, type NameOf } from '@gravionlabs/cartouche-drawing';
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

/** What the comments of the text exports call the elements that notes and frames name. */
export const flowchartNameOf = ({ nodes, lines }: Flowchart): NameOf =>
  namesOf(
    nodes.map(({ id, text }) => ({ id, name: text })),
    lines,
  );
