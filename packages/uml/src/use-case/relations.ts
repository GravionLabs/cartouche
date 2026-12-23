// The lines and texts of the relations between elements.

import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { linkLabels } from '../nested/lines';
import { nestingOf } from '../nested/nesting';
import type { UseCaseDiagramLayout } from './layout';
import type { UseCaseDiagram, UseCaseRelation } from './model';
import { useCaseSize } from './size';
import { inSystems } from './systems';
import { relationText } from './text';

/** How long the pieces are that a line is cut into, so that texts can tell where it runs. */
const PIECE = 24;

/** The text at a relation. */
export interface UseCaseText {
  readonly relationId: string;
  /** «include» or «extend», and the label; in lines. */
  readonly text: string;
  /** The middle of the text. */
  readonly x: number;
  readonly y: number;
  /** The room it takes there. */
  readonly box: Rect;
}

export interface UseCaseRelationDrawing {
  readonly relations: readonly {
    readonly relation: UseCaseRelation;
    /** From `from` to `to`. */
    readonly points: readonly Point[];
  }[];
  readonly texts: readonly UseCaseText[];
}

/**
 * The line of each relation and the texts in the order of the relations, clear of the elements, of
 * the headings of the systems and of each other.
 */
export function drawUseCaseRelations(
  diagram: UseCaseDiagram,
  layout: UseCaseDiagramLayout,
): UseCaseRelationDrawing {
  const elements = inSystems(diagram.elements);
  const relations = diagram.relations.flatMap((relation) => {
    const points = layout.routes.get(relation.id);
    return points ? [{ relation, points }] : [];
  });
  const labels = linkLabels(
    relations.map(({ relation, points }) => ({ link: relation, points: inPieces(points) })),
    relationText,
    {
      elements,
      rects: layout.elements,
      nesting: nestingOf(elements),
      isDot: () => false,
      headingOf: (element) => useCaseSize(element, true).height,
    },
  );
  return {
    relations,
    texts: labels.map(({ linkId, ...label }) => ({ relationId: linkId, ...label })),
  };
}

/** The same line with more points on it. */
function inPieces(points: readonly Point[]): Point[] {
  return [
    points[0]!,
    ...points.slice(1).flatMap((to, i) => {
      const from = points[i]!;
      const count = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / PIECE));
      return Array.from({ length: count }, (_, k) => ({
        x: from.x + ((to.x - from.x) * (k + 1)) / count,
        y: from.y + ((to.y - from.y) * (k + 1)) / count,
      }));
    }),
  ];
}
