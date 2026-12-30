// Where the lines and texts of the relations go, once: the SVG and the canvas draw the same.

import {
  type Ends,
  freeOf,
  labelPlace,
  orthogonalThrough,
  type Place,
  placeAt,
  placesAround,
  RectIndex,
  segmentIndex,
  textSize,
} from '@gravionlabs/cartouche-drawing';
import type { Point, Rect, Size } from '@gravionlabs/cartouche-format';
import type { ClassDiagramLayout } from './layout';
import { CLASS_MARKERS, classRelationStyle } from './markers';
import type { ClassDiagram, Relation } from './model';
import { MULTIPLICITY_ALONG } from './room';

/** The radius of the corners of a line. */
export const CORNER = 8;
/** How far apart the middle pieces of relations between the same two classes run. */
const PARALLEL_GAP = 16;
export { LABEL_REACH } from '@gravionlabs/cartouche-drawing';
/** A label or a multiplicity of a relation, and where it goes. */
export interface RelationText {
  readonly relationId: string;
  /** `from` and `to`: the multiplicity at that end. */
  readonly role: 'from' | 'to' | 'label';
  readonly text: string;
  /** Where the text is anchored, as `anchor` says. */
  readonly x: number;
  readonly y: number;
  readonly anchor?: 'middle' | 'end';
  /** The room it takes there. */
  readonly box: Rect;
}

export interface ClassRelationDrawing {
  /** Each relation between known classes, with its line of right angles from `from` to `to`. */
  readonly relations: readonly { readonly relation: Relation; readonly points: readonly Point[] }[];
  /** The multiplicities and labels, clear of the cards and of each other. */
  readonly texts: readonly RelationText[];
}

export function drawClassRelations(
  diagram: ClassDiagram,
  layout: ClassDiagramLayout,
): ClassRelationDrawing {
  const rect = (id: string) => layout.elements.get(id)!;
  const cards = diagram.classes.map((c) => rect(c.id));
  const pairOf = ({ from, to }: Relation) => JSON.stringify([from, to].sort());
  const known = diagram.relations.filter(({ id }) => layout.routes.has(id));
  const pairs = new Map<string, Relation[]>();
  for (const relation of known) {
    const key = pairOf(relation);
    pairs.set(key, [...(pairs.get(key) ?? []), relation]);
  }
  const obstacles = new RectIndex(cards);
  const relations = known.map((relation) => {
    const route = layout.routes.get(relation.id)!;
    const pair = pairs.get(pairOf(relation))!;
    // The loop of a class to itself already runs at right angles.
    const points =
      relation.from === relation.to
        ? route
        : orthogonalThrough(
            route[0]!,
            route[route.length - 1]!,
            // The bends; without any it is the automatic line.
            route.slice(1, -1),
            rect(relation.from),
            rect(relation.to),
            obstacles,
            (pair.indexOf(relation) - (pair.length - 1) / 2) * PARALLEL_GAP,
            straightEnds(relation),
          );
    return { relation, points };
  });
  return { relations, texts: relationTexts(relations, cards) };
}

/** Room for the marker of each end and for the corner before it. */
function straightEnds(relation: Relation): Ends {
  const { start, end } = classRelationStyle(relation);
  const room = (name: typeof start) => (name ? CLASS_MARKERS[name].width + CORNER : CORNER);
  return { start: room(start), end: room(end) };
}

/**
 * The multiplicities beside the ends of the lines and the labels in their middle, clear of the cards
 * and of each other. A label that finds no such place within `LABEL_REACH` covers a card, but no other
 * text where that can be helped: on its line, or else the nearest place beside it.
 */
function relationTexts(
  routed: ClassRelationDrawing['relations'],
  cards: readonly Rect[],
): RelationText[] {
  const segments = segmentIndex(routed.map(({ points }) => points));
  // The cards and the texts that have their place; the texts on their own, too.
  const taken = new RectIndex(cards);
  const placed = new RectIndex();
  const texts: RelationText[] = [];

  // The arrowheads of navigable ends, which no text may cover.
  for (const { relation, points } of routed) {
    if (relation.kind !== 'association' || !relation.navigable) continue;
    const last = points.length - 1;
    if (relation.navigable !== 'to') taken.add(arrowBox(points[0]!, points[1]!));
    if (relation.navigable !== 'from') taken.add(arrowBox(points[last]!, points[last - 1]!));
  }

  // First, as they have to stay at their ends.
  for (const { relation, points } of routed) {
    const { multiplicity } = relation;
    const last = points.length - 1;
    for (const [role, value, end, next] of [
      ['from', multiplicity?.from, points[0]!, points[1]!],
      ['to', multiplicity?.to, points[last]!, points[last - 1]!],
    ] as const) {
      if (!value) continue;
      const line = value.replace(/\s+/g, ' ');
      const places = besideEnd(textSize(line), end, next);
      const place = freeOf(places, taken, segments) ?? places[0]!;
      taken.add(place.box);
      placed.add(place.box);
      const { x, y, anchor, box } = place;
      texts.push({ relationId: relation.id, role, text: line, x, y, anchor, box });
    }
  }

  for (const { relation, points } of routed) {
    const { label } = relation;
    if (!label) continue;
    const place = labelPlace(points, textSize(label), taken, placed, segments);
    taken.add(place.box);
    placed.add(place.box);
    const { box } = place;
    const { x: atX, y: atY } = place;
    texts.push({
      relationId: relation.id,
      role: 'label',
      text: label,
      x: atX,
      y: atY,
      anchor: 'middle',
      box,
    });
  }
  return texts;
}

/** Where an open arrowhead lies, whose tip is at `end` of a line that goes on to `next`. */
function arrowBox(end: Point, next: Point): Rect {
  const { width, height } = CLASS_MARKERS.arrow;
  if (end.x === next.x) {
    const y = next.y < end.y ? end.y - width : end.y;
    return { x: end.x - height / 2, y, width: height, height: width };
  }
  const x = next.x < end.x ? end.x - width : end.x;
  return { x, y: end.y - height / 2, width, height };
}

/**
 * Places for a multiplicity: past the marker, to the right of a vertical line and above a horizontal
 * one; then on the other side or nearer to the end, then anywhere around it.
 */
function besideEnd(size: Size, end: Point, next: Point): Place[] {
  const upright = end.x === next.x;
  const away = Math.sign(upright ? next.y - end.y : next.x - end.x) || 1;
  const down = MULTIPLICITY_ALONG.down + size.height / 2;
  const places = upright
    ? [
        placeAt(end.x + 10, end.y + away * down, size),
        placeAt(end.x - 10, end.y + away * down, size, 'end'),
      ]
    : [MULTIPLICITY_ALONG.across, 4].flatMap((along) =>
        [-11, 11].map((aside) =>
          placeAt(end.x + away * along, end.y + aside, size, away < 0 ? 'end' : undefined),
        ),
      );
  return [...places, ...placesAround(end, size)];
}
