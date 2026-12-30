import { namesOf, type NameOf } from '@gravionlabs/cartouche-drawing';
import { annotationSupport } from '@gravionlabs/cartouche-format';
import type { ClassDiagram } from './model';

/** The notes and frames of class diagrams, which may name packages, classes and relations. */
export const classDiagramAnnotations = annotationSupport<ClassDiagram>(
  ({ packages, classes, relations }) => [...packages, ...classes, ...relations].map(({ id }) => id),
);

/** What the comments of the text exports call the elements that notes and frames name. */
export const classDiagramNameOf = ({ packages, classes, relations }: ClassDiagram): NameOf =>
  namesOf([...packages, ...classes], relations);
