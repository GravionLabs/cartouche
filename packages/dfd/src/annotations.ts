import { namesOf, type NameOf } from '@gravionlabs/cartouche-drawing';
import type { AnnotationSupport } from '@gravionlabs/cartouche-format';
import type { DataFlowDiagram } from './model';

/** The notes and frames of data flow diagrams, which may name elements and flows. */
export const dataFlowDiagramAnnotations: AnnotationSupport<DataFlowDiagram> = {
  list: ({ annotations = [] }) => annotations,
  replace(diagram, annotations) {
    if (annotations.length > 0) return { ...diagram, annotations };
    const { annotations: _, ...rest } = diagram;
    return rest;
  },
  targets: ({ elements, flows }) => [...elements, ...flows].map(({ id }) => id),
};

/** What the comments of the text exports call the elements that notes and frames name. */
export const dataFlowDiagramNameOf = ({ elements, flows }: DataFlowDiagram): NameOf =>
  namesOf(elements, flows);
