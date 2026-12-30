import { namesOf, type NameOf } from '@gravionlabs/cartouche-drawing';
import type { AnnotationSupport } from '@gravionlabs/cartouche-format';
import type { ErDiagram } from './model';

/** The notes and frames of entity-relationship diagrams, which may name entities and relationships. */
export const erDiagramAnnotations: AnnotationSupport<ErDiagram> = {
  list: ({ annotations = [] }) => annotations,
  replace(diagram, annotations) {
    if (annotations.length > 0) return { ...diagram, annotations };
    const { annotations: _, ...rest } = diagram;
    return rest;
  },
  targets: ({ entities, relationships }) => [...entities, ...relationships].map(({ id }) => id),
};

/** What the comments of the text exports call the elements that notes and frames name. */
export const erDiagramNameOf = ({ entities, relationships }: ErDiagram): NameOf =>
  namesOf(entities, relationships);
