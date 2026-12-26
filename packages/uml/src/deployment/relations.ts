// Where the lines and labels of the relations go, once: the SVG and the canvas draw the same.

import { type Ends, OPEN_ARROW } from '@gravionlabs/cartouche-drawing';
import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { moveApart } from '../nested/apart';
import { drawNestedLines } from '../nested/lines';
import type { DeploymentDiagramLayout } from './layout';
import type { DeploymentDiagram, DeploymentRelation } from './model';
import { onNodeOutline } from './outline';
import { DEPLOYMENT_CARD, deploymentSize } from './size';

/** The radius of the corners of a line. */
export const CORNER = 8;

/** Room for the arrow and for the corner before it. */
const ENDS: Ends = { start: CORNER, end: OPEN_ARROW.width + CORNER };

/** The label of a relation. */
export interface DeploymentText {
  readonly relationId: string;
  readonly text: string;
  /** The middle of the text. */
  readonly x: number;
  readonly y: number;
  /** The room it takes there. */
  readonly box: Rect;
}

export interface DeploymentRelationDrawing {
  /** Each relation between known elements. */
  readonly relations: readonly {
    readonly relation: DeploymentRelation;
    /** The line of right angles from `from` to `to`, up to their outlines. */
    readonly points: readonly Point[];
  }[];
  /** The labels, clear of the cards, of the headings and of each other. */
  readonly texts: readonly DeploymentText[];
}

export function drawDeploymentRelations(
  diagram: DeploymentDiagram,
  layout: DeploymentDiagramLayout,
): DeploymentRelationDrawing {
  const nodes = new Set(diagram.elements.filter((e) => e.type === 'node').map(({ id }) => id));
  const { lines, labels } = drawNestedLines({
    elements: diagram.elements,
    links: diagram.relations,
    rects: layout.elements,
    routes: layout.routes,
    isDot: () => false,
    headingOf: (element) => deploymentSize(element, true).height,
    labelOf: ({ label }) => label ?? '',
    ends: ENDS,
    // A dashed line on a plain one is not seen.
    keepApart: moveApart,
    rightBorderOf: ({ type }) => (type === 'node' ? DEPLOYMENT_CARD.depth : 2),
  });
  return {
    relations: lines.map(({ link, points }) => {
      const trimmed = [...points];
      const last = trimmed.length - 1;
      if (nodes.has(link.from)) {
        trimmed[0] = onNodeOutline(points[0]!, points[1]!, layout.elements.get(link.from)!);
      }
      if (nodes.has(link.to)) {
        const rect = layout.elements.get(link.to)!;
        trimmed[last] = onNodeOutline(points[last]!, points[last - 1]!, rect);
      }
      return { relation: link, points: trimmed };
    }),
    texts: labels.map(({ linkId, ...label }) => ({ relationId: linkId, ...label })),
  };
}
