import { namesOf, type NameOf } from '@gravionlabs/cartouche-drawing';
import { annotationSupport } from '@gravionlabs/cartouche-format';
import type { UseCaseDiagram } from './model';

/** The notes and frames of use case diagrams, which may name elements and relations. */
export const useCaseDiagramAnnotations = annotationSupport<UseCaseDiagram>(
  ({ elements, relations }) => [...elements, ...relations].map(({ id }) => id),
);

/** What the comments of the text exports call the elements that notes and frames name. */
export const useCaseDiagramNameOf = ({ elements, relations }: UseCaseDiagram): NameOf =>
  namesOf(elements, relations);
