// Where the lines, signs and labels of the relationships go, once: the SVG and the canvas draw the same.

import {
  byPair,
  labelPlace,
  orthogonalThrough,
  pairOf,
  PARALLEL_GAP,
  RectIndex,
  segmentIndex,
  textSize,
} from '@gravionlabs/cartouche-drawing';
import type { Point, Rect } from '@gravionlabs/cartouche-format';
import type { ErDiagramLayout } from './layout';
import { END_ROOM, SIGN } from './markers';
import type { ErDiagram, Relationship } from './model';
import { oneLine } from './size';

/** The label of a relationship, and where it goes. */
export interface RelationshipText {
  readonly relationshipId: string;
  readonly text: string;
  /** The middle of the text. */
  readonly x: number;
  readonly y: number;
  /** The room it takes there. */
  readonly box: Rect;
}

export interface ErRelationshipDrawing {
  /** Each relationship between known entities, with its line of right angles from `from` to `to`. */
  readonly relationships: readonly {
    readonly relationship: Relationship;
    readonly points: readonly Point[];
  }[];
  /** The room of the sign at each end of each line. */
  readonly signs: readonly Rect[];
  /** The labels, clear of the cards, of the signs and of each other. */
  readonly texts: readonly RelationshipText[];
}

export function drawErRelationships(
  diagram: ErDiagram,
  layout: ErDiagramLayout,
): ErRelationshipDrawing {
  const rect = (id: string) => layout.elements.get(id)!;
  const cards = diagram.entities.map((e) => rect(e.id));
  const known = diagram.relationships.filter(({ id }) => layout.routes.has(id));
  const pairs = byPair(known);
  const obstacles = new RectIndex(cards);
  const relationships = known.map((relationship) => {
    const route = layout.routes.get(relationship.id)!;
    const pair = pairs.get(pairOf(relationship))!;
    // The loop of an entity to itself already runs at right angles.
    const points =
      relationship.from === relationship.to
        ? route
        : orthogonalThrough(
            route[0]!,
            route[route.length - 1]!,
            // The bends; without any it is the automatic line.
            route.slice(1, -1),
            rect(relationship.from),
            rect(relationship.to),
            obstacles,
            (pair.indexOf(relationship) - (pair.length - 1) / 2) * PARALLEL_GAP,
            { start: END_ROOM, end: END_ROOM },
          );
    return { relationship, points };
  });

  const signs = relationships.flatMap(({ points }) => [
    signBox(points[0]!, points[1]!),
    signBox(points[points.length - 1]!, points[points.length - 2]!),
  ]);

  const segments = segmentIndex(relationships.map(({ points }) => points));
  // The cards, the signs and the labels that have their place; signs and labels on their own, too.
  const taken = new RectIndex([...cards, ...signs]);
  const placed = new RectIndex(signs);
  const texts: RelationshipText[] = [];
  for (const { relationship, points } of relationships) {
    const text = oneLine(relationship.label ?? '');
    if (!text) continue;
    const { x, y, box } = labelPlace(points, textSize(text), taken, placed, segments);
    taken.add(box);
    placed.add(box);
    texts.push({ relationshipId: relationship.id, text, x, y, box });
  }
  return { relationships, signs, texts };
}

/** The room of the sign at `end`, along the line to `next`. */
function signBox(end: Point, next: Point | undefined): Rect {
  const { length, across } = SIGN;
  if (!next || end.x === next.x) {
    const up = next !== undefined && next.y < end.y;
    return { x: end.x - across / 2, y: up ? end.y - length : end.y, width: across, height: length };
  }
  const x = next.x < end.x ? end.x - length : end.x;
  return { x, y: end.y - across / 2, width: length, height: across };
}
