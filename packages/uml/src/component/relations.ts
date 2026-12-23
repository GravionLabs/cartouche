// The lines, half circles and labels of the relations between elements.

import {
  byPair,
  orthogonal,
  pairOf,
  PARALLEL_GAP,
  RectIndex,
  type Side,
} from '@gravionlabs/cartouche-drawing';
import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { linkLabels, obstacleIndex, type Placed } from '../nested/lines';
import { ancestorsOf, nestingOf } from '../nested/nesting';
import type { ComponentDiagramLayout } from './layout';
import type { ComponentDiagram, ComponentElement, ComponentRelation } from './model';
import { attachBox, circleBox, isCircle } from './routes';
import { COMPONENT_CARD, componentSize, interfaceCircle, interfaceName } from './size';

/** The radius of the corners of a line. */
export const CORNER = 8;
/** How long the straight pieces at the ends of a line should be: the last one has the arrow. */
const ENDS = { start: 4, end: 14 };
/** How far apart lines end at one side of a circle, and how far from its middle at most. */
const APART = 8;
const MOST_ASIDE = 8;

/** The sides of a circle that lines can take: its name is below. */
const SIDES = ['top', 'left', 'right'] as const;
type NamelessSide = (typeof SIDES)[number];

/** The half circle around an interface that lines of `requires` end at. */
export interface ComponentSocket {
  readonly interfaceId: string;
  readonly center: Point;
  readonly side: Side;
}

/** The label of a relation. */
export interface ComponentText {
  readonly relationId: string;
  readonly text: string;
  /** The middle of the text. */
  readonly x: number;
  readonly y: number;
  /** The room it takes there. */
  readonly box: Rect;
}

export interface ComponentRelationDrawing {
  readonly relations: readonly {
    readonly relation: ComponentRelation;
    /** The line of right angles from `from` to `to`; at an interface up to its circle. */
    readonly points: readonly Point[];
  }[];
  readonly sockets: readonly ComponentSocket[];
  readonly texts: readonly ComponentText[];
}

type End = 'from' | 'to';

/** Where a relation meets the circle of an interface, if not straight from its first line. */
interface Meeting {
  readonly side: Side;
  /** How far from the middle of the side. */
  readonly aside: number;
}

/** The radius a relation ends at on an interface. */
const radiusAt = ({ kind }: ComponentRelation, end: End): number =>
  end === 'to' && kind === 'requires' ? COMPONENT_CARD.socket : COMPONENT_CARD.radius;

/** The side of a circle towards a point; never the bottom, where the name is. */
function sideTowards(center: Point, { x, y }: Point): NamelessSide {
  const dx = x - center.x;
  const dy = y - center.y;
  if (dy < 0 && -dy >= Math.abs(dx)) return 'top';
  return dx < 0 ? 'left' : 'right';
}

/**
 * The line of each relation with a first line, the half circles of the required interfaces and the
 * labels in the order of the relations, clear of the cards, of the headings and of each other.
 */
export function drawComponentRelations(
  diagram: ComponentDiagram,
  layout: ComponentDiagramLayout,
): ComponentRelationDrawing {
  const nesting = nestingOf(diagram.elements);
  const elements = new Map(diagram.elements.map((element) => [element.id, element]));
  const rect = (id: string) => layout.elements.get(id)!;
  const circle = (id: string) => isCircle(elements.get(id)!, nesting);
  const known = diagram.relations.filter(({ id }) => layout.routes.has(id));
  const pairs = byPair(known);
  const placed: Placed<ComponentElement> = {
    elements: diagram.elements,
    rects: layout.elements,
    nesting,
    isDot: () => false,
    headingOf: (element) => componentSize(element, true).height,
  };
  // With a pixel around each, so that no line runs along the border of a card.
  const obstaclesFor = obstacleIndex(placed, (element) =>
    (isCircle(element, nesting)
      ? [circleBox(rect(element.id)), interfaceName(rect(element.id))]
      : [rect(element.id)]
    ).map(grown),
  );
  /** An element lies in the other, or both are one: the first line is the line. */
  const direct = ({ from, to }: ComponentRelation): boolean =>
    from === to ||
    ancestorsOf(nesting, from).includes(to) ||
    ancestorsOf(nesting, to).includes(from);
  const holdersOf = ({ from, to }: ComponentRelation) =>
    new Set([...ancestorsOf(nesting, from), ...ancestorsOf(nesting, to)]);
  const cards = new RectIndex(diagram.elements.map(({ id }) => rect(id)));
  /** The line of a relation that meets circles as given; `shift` moves its middle piece. */
  const routed = (
    relation: ComponentRelation,
    meeting: Partial<Record<End, Meeting>>,
    shift: number,
  ): readonly Point[] => {
    const route = layout.routes.get(relation.id)!;
    const at = (end: End, straight: Point): { point: Point; box: Rect } => {
      const id = relation[end];
      const met = meeting[end];
      if (!met) return { point: straight, box: rect(id) };
      const box = attachBox(rect(id), radiusAt(relation, end));
      return { point: pointOn(box, interfaceCircle(rect(id)), met), box };
    };
    const from = at('from', route[0]!);
    const to = at('to', route[route.length - 1]!);
    const obstacles = obstaclesFor(holdersOf(relation));
    return orthogonal(from.point, to.point, from.box, to.box, obstacles, shift, ENDS);
  };
  const meetings = meetingsAt(
    known.filter((r) => !direct(r)),
    circle,
    rect,
    (relation, meeting) => {
      // With room around the line, as it may end somewhere else on the side.
      const hit = hitBy(routed(relation, meeting, 0), cards);
      for (const id of [relation.from, relation.to, ...holdersOf(relation)]) hit.delete(rect(id));
      return hit.size === 0;
    },
  );

  const relations = known.map((relation) => {
    const route = layout.routes.get(relation.id)!;
    let points = route;
    if (!direct(relation)) {
      const meeting = meetings.get(relation.id) ?? {};
      const pair = pairs.get(pairOf(relation))!;
      const aside = meeting.to?.aside ?? meeting.from?.aside ?? 0;
      const apart = (pair.indexOf(relation) - (pair.length - 1) / 2) * PARALLEL_GAP;
      points = routed(relation, meeting, pair.length > 1 ? apart : aside);
    }
    // A loop is not moved: its ends are not on a side of the circle.
    if (relation.from !== relation.to) {
      const trimmed = [...points];
      const last = trimmed.length - 1;
      if (circle(relation.from)) {
        const center = interfaceCircle(rect(relation.from));
        trimmed[0] = upTo(trimmed[0]!, trimmed[1]!, center, radiusAt(relation, 'from'));
      }
      if (circle(relation.to)) {
        const center = interfaceCircle(rect(relation.to));
        trimmed[last] = upTo(trimmed[last]!, trimmed[last - 1]!, center, radiusAt(relation, 'to'));
      }
      points = trimmed;
    }
    return { relation, points };
  });

  const sockets = new Map<string, ComponentSocket>();
  for (const { relation, points } of relations) {
    const { kind, from, to } = relation;
    if (kind !== 'requires' || from === to || !circle(to)) continue;
    const center = interfaceCircle(rect(to));
    const before = points[points.length - 2]!;
    const side =
      meetings.get(relation.id)?.to?.side ?? sideOf(points[points.length - 1]!, before, center);
    sockets.set(JSON.stringify([to, side]), { interfaceId: to, center, side });
  }

  const labels = linkLabels(
    relations.map(({ relation, points }) => ({ link: relation, points })),
    ({ label }) => label ?? '',
    placed,
  );
  return {
    relations,
    sockets: [...sockets.values()],
    texts: labels.map(({ linkId, ...label }) => ({ relationId: linkId, ...label })),
  };
}

/** An end of a relation at the circle of an interface. */
interface InterfaceEnd {
  readonly relation: ComponentRelation;
  readonly end: End;
  /** The middle of the element at the other end. */
  readonly towards: Point;
  /** The side of the circle towards it. */
  readonly nearest: NamelessSide;
}

/**
 * The side of its circle each relation meets an interface at, and where on it: those that share a
 * side end beside each other, in the order of where they come from.
 */
function meetingsAt(
  relations: readonly ComponentRelation[],
  circle: (id: string) => boolean,
  rect: (id: string) => Rect,
  /** Whether the line that meets circles like this runs through nothing. */
  isClear: (relation: ComponentRelation, meeting: Partial<Record<End, Meeting>>) => boolean,
): Map<string, Partial<Record<End, Meeting>>> {
  const ends = new Map<string, InterfaceEnd[]>();
  for (const relation of relations) {
    for (const end of ['from', 'to'] as const) {
      const id = relation[end];
      if (!circle(id)) continue;
      const other = rect(relation[end === 'from' ? 'to' : 'from']);
      const towards = { x: other.x + other.width / 2, y: other.y + other.height / 2 };
      const nearest = sideTowards(interfaceCircle(rect(id)), towards);
      const item = { relation, end, towards, nearest };
      if (ends.has(id)) ends.get(id)!.push(item);
      else ends.set(id, [item]);
    }
  }

  const sides = new Map<string, { id: string; end: End; side: Side; order: number }[]>();
  for (const [interfaceId, group] of ends) {
    const clear = ({ relation, end }: InterfaceEnd, side: Side): boolean =>
      isClear(relation, { [end]: { side, aside: 0 } });
    const required = group.filter((e) => e.end === 'to' && e.relation.kind === 'requires');
    // One half circle for all who require: on the side that keeps most of their lines clear.
    const socketSide =
      required.length > 0
        ? SIDES.map((side) => ({
            side,
            clear: required.filter((e) => clear(e, side)).length,
            nearest: required.filter((e) => e.nearest === side).length,
          })).sort((a, b) => b.clear - a.clear || b.nearest - a.nearest)[0]!.side
        : undefined;
    for (const item of group) {
      const { relation, end, towards, nearest } = item;
      let side: Side | undefined = socketSide;
      if (!required.includes(item)) {
        // The side towards the other end, unless only another one keeps the line off the cards.
        const free = [nearest, ...SIDES.filter((other) => other !== nearest)].filter(
          (other) => other !== socketSide,
        );
        side = free.find((other) => clear(item, other)) ?? free[0]!;
      }
      const order = side === 'top' ? towards.x : towards.y;
      const key = JSON.stringify([interfaceId, side]);
      const meeting = { id: relation.id, end, side: side!, order };
      if (sides.has(key)) sides.get(key)!.push(meeting);
      else sides.set(key, [meeting]);
    }
  }

  const meetings = new Map<string, Partial<Record<End, Meeting>>>();
  for (const group of sides.values()) {
    const apart = Math.min(APART, (2 * MOST_ASIDE) / Math.max(1, group.length - 1));
    group
      .sort((a, b) => a.order - b.order)
      .forEach(({ id, end, side }, index) => {
        const aside = (index - (group.length - 1) / 2) * apart;
        meetings.set(id, { ...meetings.get(id), [end]: { side, aside } });
      });
  }
  return meetings;
}

const grown = ({ x, y, width, height }: Rect): Rect => ({
  x: x - 1,
  y: y - 1,
  width: width + 2,
  height: height + 2,
});

/** The rectangles a line of right angles runs through or close by. */
function hitBy(points: readonly Point[], rects: RectIndex): Set<Rect> {
  const near = MOST_ASIDE + 1;
  const hit = new Set<Rect>();
  points.slice(1).forEach((to, index) => {
    const from = points[index]!;
    rects.collect(
      {
        x: Math.min(from.x, to.x) - near,
        y: Math.min(from.y, to.y) - near,
        width: Math.abs(to.x - from.x) + 2 * near,
        height: Math.abs(to.y - from.y) + 2 * near,
      },
      hit,
    );
  });
  return hit;
}

/** The point of an attach box on a side of the circle. */
function pointOn(box: Rect, center: Point, { side, aside }: Meeting): Point {
  if (side === 'top') return { x: center.x + aside, y: box.y };
  return { x: side === 'left' ? box.x : box.x + box.width, y: center.y + aside };
}

/** The side of a circle a line comes in from, by its last straight piece. */
function sideOf(end: Point, before: Point, center: Point): Side {
  if (end.y === before.y) return before.x < center.x ? 'left' : 'right';
  return before.y < center.y ? 'top' : 'bottom';
}

/**
 * The end of a straight piece that comes from `next`, moved along it onto the circle of `radius`; as
 * it is when the piece passes beside the circle or is not level or upright.
 */
function upTo(end: Point, next: Point, center: Point, radius: number): Point {
  const level = end.y === next.y;
  if (!level && end.x !== next.x) return end;
  const aside = level ? end.y - center.y : end.x - center.x;
  if (Math.abs(aside) >= radius) return end;
  const reach = Math.sqrt(radius ** 2 - aside ** 2);
  return level
    ? { x: center.x + (next.x < center.x ? -reach : reach), y: end.y }
    : { x: end.x, y: center.y + (next.y < center.y ? -reach : reach) };
}
