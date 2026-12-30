import { namesOf, type NameOf } from '@gravionlabs/cartouche-drawing';
import { annotationSupport } from '@gravionlabs/cartouche-format';
import type { ComponentDiagram } from './model';

/** The notes and frames of component diagrams, which may name elements and relations. */
export const componentDiagramAnnotations = annotationSupport<ComponentDiagram>(
  ({ elements, relations }) => [...elements, ...relations].map(({ id }) => id),
);

/** What the comments of the text exports call the elements that notes and frames name. */
export const componentDiagramNameOf = ({ elements, relations }: ComponentDiagram): NameOf =>
  namesOf(elements, relations);
