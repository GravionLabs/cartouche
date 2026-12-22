// Where the lines and texts of the relations go, once: the SVG and the canvas draw the same.

import { distance, toward, textSize } from '@gravionlabs/cartouche-drawing';
import type { Point, Rect, Size } from '@gravionlabs/cartouche-format';
import { type Ends, orthogonal } from '../svg/orthogonal';
import { RectIndex, overlaps } from '../svg/rect-index';
import type { ClassDiagramLayout } from './layout';
import { CLASS_MARKERS, CLASS_RELATION_STYLES } from './markers';
import type { ClassDiagram, Relation } from './model';
import { MULTIPLICITY_ALONG } from './room';

/** The radius of the corners of a line. */
export const CORNER = 8;
/** How far apart the middle pieces of relations between the same two classes run. */
const PARALLEL_GAP = 16;
/** How much of a line stays visible at each end of a label that lies on it. */
const VISIBLE = 6;
/** How far from its place a multiplicity is looked for, and in which steps. */
const REACH = 240;
const STEP = 4;
/**
 * How far from its line a label may stand, from the line to the nearest side of the label. Enough to
 * get past cards of about 450 px between which a line runs at half their height.
 */
export const LABEL_REACH = 240;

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
        : orthogonal(
            route[0]!,
            route[route.length - 1]!,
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
function straightEnds({ kind }: Relation): Ends {
  const { start, end } = CLASS_RELATION_STYLES[kind];
  const room = (name: typeof start) => (name ? CLASS_MARKERS[name].width + CORNER : CORNER);
  return { start: room(start), end: room(end) };
}

/** A place for a text: the point it is anchored at and the room it takes there. */
interface Place {
  readonly x: number;
  readonly y: number;
  readonly anchor?: 'middle' | 'end';
  readonly box: Rect;
}

function placeAt(x: number, y: number, size: Size, anchor?: 'middle' | 'end'): Place {
  const left = anchor === 'middle' ? x - size.width / 2 : anchor === 'end' ? x - size.width : x;
  return { x, y, anchor, box: { x: left, y: y - size.height / 2, ...size } };
}

/** Places above, below, left and right of a point, the nearest first. */
function placesAround(point: Point, size: Size): Place[] {
  const places: Place[] = [];
  for (let gap = STEP; gap <= REACH; gap += STEP) places.push(...placesAt(point, size, gap));
  return places;
}

/** The places above, below, left and right of a point, `gap` away from it. */
function placesAt({ x, y }: Point, size: Size, gap: number): Place[] {
  const up = size.height / 2 + gap;
  const aside = size.width / 2 + gap;
  return (
    [
      [0, -up],
      [0, up],
      [-aside, 0],
      [aside, 0],
    ] as const
  ).map(([dx, dy]) => placeAt(x + dx, y + dy, size, 'middle'));
}

/** Places beside a line, the nearest first: at its middle, then towards its ends. */
function besideLine(points: readonly Point[], size: Size): Place[] {
  const along = [0.5, 0.25, 0.75].map((share) => pointAlong(points, share));
  const places: Place[] = [];
  for (let gap = STEP; gap <= LABEL_REACH; gap += STEP) {
    for (const point of along) places.push(...placesAt(point, size, gap));
  }
  return places;
}

const clearOf =
  (...rects: readonly RectIndex[]) =>
  (place: Place) =>
    !rects.some((index) => index.overlaps(place.box));

/** The first place clear of `taken` and of the lines; else the first one clear of `taken`. */
function freeOf(places: readonly Place[], taken: RectIndex, lines: RectIndex): Place | undefined {
  return places.find(clearOf(taken, lines)) ?? places.find(clearOf(taken));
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
  const segments = new RectIndex();
  for (const { points } of routed) {
    points.slice(1).forEach((b, i) => {
      const a = points[i]!;
      segments.add({
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        width: Math.abs(a.x - b.x),
        height: Math.abs(a.y - b.y),
      });
    });
  }
  // The cards and the texts that have their place; the texts on their own, too.
  const taken = new RectIndex(cards);
  const placed = new RectIndex();
  const texts: RelationText[] = [];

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
    const size = textSize(label);
    const middle = pointAlong(points, 0.5);
    const onLine = placeAt(middle.x, middle.y, size, 'middle');
    const { x, y, width, height } = onLine.box;
    const wide = {
      x: x - VISIBLE,
      y: y - VISIBLE,
      width: width + 2 * VISIBLE,
      height: height + 2 * VISIBLE,
    };
    // In the middle of the line only when both ends of the line still show.
    const hides = [points[0]!, points[points.length - 1]!].some((end) =>
      overlaps(wide, { ...end, width: 0, height: 0 }),
    );
    let place = onLine;
    if (hides || !clearOf(taken)(onLine)) {
      const beside = besideLine(points, size);
      place =
        freeOf(beside, taken, segments) ?? [onLine, ...beside].find(clearOf(placed)) ?? onLine;
    }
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

/** The point this share of its length along a line. */
function pointAlong(points: readonly Point[], share: number): Point {
  let rest =
    share * points.slice(1).reduce((sum, point, i) => sum + distance(points[i]!, point), 0);
  for (let i = 1; i < points.length; i++) {
    const length = distance(points[i - 1]!, points[i]!);
    if (rest <= length) return toward(points[i - 1]!, points[i]!, rest);
    rest -= length;
  }
  return points[0]!;
}
