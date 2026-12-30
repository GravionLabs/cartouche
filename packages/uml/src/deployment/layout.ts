import { annotateLinked, layoutNested } from '@gravionlabs/cartouche-drawing';
import {
  type Annotation,
  type DiagramLayout,
  type Point,
  unionRects,
} from '@gravionlabs/cartouche-format';
import type { DeploymentDiagram } from './model';
import { drawDeploymentRelations } from './relations';
import { deploymentSize } from './size';

/**
 * Room between the border of a node and the elements inside it; below its heading too. A relation
 * of an element to itself fits into it.
 */
export const DEPLOYMENT_PADDING = 40;

export interface DeploymentDiagramLayout extends DiagramLayout {
  /**
   * The first line of each relation by its id, from the rectangle of `from` to that of `to`. A
   * relation from or to an unknown element has none.
   */
  readonly routes: ReadonlyMap<string, readonly Point[]>;
}

/**
 * Places every element and relation. Given positions are kept, and a node with others inside
 * encloses them; the same diagram gives the same layout, in whole pixels.
 *
 * Elements without a position are placed in layers, in the direction and spacing of the diagram.
 * Where some elements of one level are placed already, by a position of their own or of an element
 * inside them, the others go to the right of them, or else below. Notes and frames come last and
 * move nothing.
 */
export function layoutDeploymentDiagram(diagram: DeploymentDiagram): DeploymentDiagramLayout {
  const labels = new Map(diagram.relations.map(({ id, label }) => [id, label ?? '']));
  const layout = layoutNested({
    elements: diagram.elements,
    links: diagram.relations,
    direction: diagram.direction,
    spacing: diagram.spacing,
    sizeOf: deploymentSize,
    labelOf: ({ id }) => labels.get(id)!,
    padding: DEPLOYMENT_PADDING,
  });
  return diagram.annotations ? withAnnotations(layout, diagram, diagram.annotations) : layout;
}

/** The layout with the places of the notes and frames. */
function withAnnotations(
  layout: DeploymentDiagramLayout,
  diagram: DeploymentDiagram,
  annotations: readonly Annotation[],
): DeploymentDiagramLayout {
  const { relations, texts } = drawDeploymentRelations(diagram, layout);
  const holders = new Set(diagram.elements.map(({ parent }) => parent));
  const byId = new Map(diagram.elements.map((element) => [element.id, element]));
  const annotated = annotateLinked(annotations, {
    elements: layout.elements,
    routes: new Map(relations.map(({ relation, points }) => [relation.id, points])),
    labels: texts.map(({ relationId, box }) => ({ linkId: relationId, box })),
    ids: diagram.elements.map(({ id }) => id),
    headingOf: (id) => (holders.has(id) ? deploymentSize(byId.get(id)!, true).height : undefined),
  });
  return { ...layout, bounds: unionRects([...annotated.elements.values()]), ...annotated };
}
