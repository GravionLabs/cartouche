// Where the lines and texts of an activity diagram go, once: the SVG and the canvas draw the same.

import {
  byPair,
  type Ends,
  freeOf,
  labelPlace,
  LOOP,
  OPEN_ARROW,
  orthogonal,
  overlaps,
  PARALLEL_GAP,
  pairOf,
  type Place,
  placeAt,
  placesAround,
  RectIndex,
  segmentIndex,
  textSize,
} from '@gravionlabs/cartouche-drawing';
import {
  type Direction,
  isHorizontal,
  type Point,
  type Rect,
  type Size,
} from '@gravionlabs/cartouche-format';
import { type ActivityDiagramLayout, NAME_GAP } from './layout';
import type { ActivityDiagram, ActivityFlow, ActivityNode } from './model';
import { flowText } from './size';

/** The radius of the corners of a line. */
export const CORNER = 8;
/** How far a line that goes around something runs out of a side, and stays from what it passes. */
const AROUND = 16;
/** How far beside the ends of a flow a way around is looked for. */
const REACH = 160;

/** A text of the picture: the guard of a flow or the name of a decision. */
export interface ActivityText {
  /** The id of the flow or of the node. */
  readonly elementId: string;
  readonly text: string;
  /** The middle of the text. */
  readonly x: number;
  readonly y: number;
  /** The room it takes there. */
  readonly box: Rect;
}

export interface ActivityFlowDrawing {
  /** Each flow between known nodes, with its line of right angles from `from` to `to`. */
  readonly flows: readonly { readonly flow: ActivityFlow; readonly points: readonly Point[] }[];
  /** The names of the decisions, beside their diamonds. */
  readonly names: readonly ActivityText[];
  /** The guards. They and the names are clear of the nodes and of each other. */
  readonly guards: readonly ActivityText[];
}

export function drawActivityFlows(
  diagram: ActivityDiagram,
  layout: ActivityDiagramLayout,
): ActivityFlowDrawing {
  const rect = (id: string) => layout.elements.get(id)!;
  const known = diagram.flows.filter(({ id }) => layout.routes.has(id));
  const direction = diagram.direction ?? 'top-bottom';
  const anchors = anchorsOf(diagram.nodes, known, direction, rect);
  const obstacles = new RectIndex(diagram.nodes.map(({ id }) => rect(id)));
  const pairs = byPair(known);

  const flows = known.map((flow) => {
    if (flow.from === flow.to) {
      const index = pairs.get(pairOf(flow))!.indexOf(flow);
      return { flow, points: loop(rect(flow.from), LOOP + index * PARALLEL_GAP) };
    }
    const pair = pairs.get(pairOf(flow))!;
    const offset = (pair.indexOf(flow) - (pair.length - 1) / 2) * PARALLEL_GAP;
    const start = anchors.get(`from ${flow.id}`)!;
    const end = anchors.get(`to ${flow.id}`)!;
    let points: readonly Point[] | undefined;
    if (start.side !== end.side) {
      const from = rect(flow.from);
      const to = rect(flow.to);
      points = orthogonal(start.point, end.point, from, to, obstacles, offset, ENDS);
      if (!isClean(points, start, end, obstacles)) points = undefined;
    }
    points ??= detour(start, end, offset, obstacles);
    return { flow, points };
  });

  const lines = segmentIndex(flows.map(({ points }) => points));
  const taken = new RectIndex(diagram.nodes.map(({ id }) => rect(id)));
  const placed = new RectIndex();
  const put = (elementId: string, text: string, { box }: Place): ActivityText => {
    taken.add(box);
    placed.add(box);
    return { elementId, text, x: box.x + box.width / 2, y: box.y + box.height / 2, box };
  };
  const names = diagram.nodes.flatMap((node) => {
    if (node.type !== 'decision' || !node.name) return [];
    const places = besideDiamond(rect(node.id), textSize(node.name));
    return [put(node.id, node.name, freeOf(places, taken, lines) ?? places[0]!)];
  });
  const guards = flows.flatMap(({ flow, points }) => {
    const text = flowText(flow);
    if (!text) return [];
    const size = textSize(text);
    let place = labelPlace(points, size, taken, placed, lines);
    // Where another line runs through it, one could not say which of the two it belongs to.
    if (meetsAnother(place.box, points, lines)) {
      const clear = piecesOf(points)
        .sort((a, b) => b.width + b.height - (a.width + a.height))
        .flatMap(({ x, y, width, height }) =>
          placesAround({ x: x + width / 2, y: y + height / 2 }, size).slice(0, NEARBY),
        )
        .find((p) => !taken.overlaps(p.box) && !lines.overlaps(p.box));
      place = clear ?? place;
    }
    return [put(flow.id, text, place)];
  });
  return { flows, names, guards };
}

/** How many of the places around a point are near enough to a line for its guard: 4 per step. */
const NEARBY = 16;

/** Whether a line other than the one of these points runs through a box. */
function meetsAnother(box: Rect, points: readonly Point[], lines: RectIndex): boolean {
  const hit = new Set<Rect>();
  lines.collect(box, hit);
  const own = piecesOf(points);
  return [...hit].some(
    (r) =>
      !own.some((o) => o.x === r.x && o.y === r.y && o.width === r.width && o.height === r.height),
  );
}

/** Room for the arrow and for the corner before it. */
const ENDS: Ends = { start: CORNER, end: OPEN_ARROW.width + CORNER };

type Side = 'top' | 'bottom' | 'left' | 'right';

/** Where one end of a flow touches its node. */
interface Anchor {
  readonly side: Side;
  readonly point: Point;
}

const NORMALS: Readonly<Record<Side, Point>> = {
  right: { x: 1, y: 0 },
  left: { x: -1, y: 0 },
  bottom: { x: 0, y: 1 },
  top: { x: 0, y: -1 },
};
const SIDES = Object.keys(NORMALS) as Side[];

interface End {
  /** `from` or `to` and the id of the flow. */
  readonly key: string;
  readonly out: boolean;
  /** The id of the node at the other end. */
  readonly other: string;
}

/**
 * Where the ends of all flows are, by `from <id>` and `to <id>`. A card, a diamond and a dot take
 * them in the middle of a side, which is on the shape; the flows that arrive and those that leave
 * take different sides where they can, and so do the flows out of a diamond. Along a bar they are
 * spread, in the order of the nodes they come from or go to.
 */
function anchorsOf(
  nodes: readonly ActivityNode[],
  flows: readonly ActivityFlow[],
  direction: Direction,
  rect: (id: string) => Rect,
): Map<string, Anchor> {
  const sideways = isHorizontal(direction);
  const ends = new Map<string, End[]>(nodes.map(({ id }) => [id, []]));
  for (const { id, from, to } of flows) {
    if (from === to) continue;
    ends.get(from)!.push({ key: `from ${id}`, out: true, other: to });
    ends.get(to)!.push({ key: `to ${id}`, out: false, other: from });
  }

  const anchors = new Map<string, Anchor>();
  for (const node of nodes) {
    const box = rect(node.id);
    const own = ends.get(node.id)!;
    if (node.type === 'fork') spread(box, own, sideways, rect, anchors);
    else choose(node, box, own, direction, rect, anchors);
  }
  shiftParallel(nodes, flows, rect, anchors);
  return anchors;
}

/** The anchors along a bar: on the side that faces the other node. */
function spread(
  box: Rect,
  ends: readonly End[],
  sideways: boolean,
  rect: (id: string) => Rect,
  anchors: Map<string, Anchor>,
): void {
  const along = (r: Rect) => (sideways ? center(r).x : center(r).y);
  const across = (r: Rect) => (sideways ? center(r).y : center(r).x);
  const sides: readonly [Side, Side] = sideways ? ['left', 'right'] : ['top', 'bottom'];
  const bySide = new Map<Side, End[]>(sides.map((side) => [side, []]));
  for (const end of ends) {
    const difference = along(rect(end.other)) - along(box);
    const behind = difference < 0 || (difference === 0 && !end.out);
    bySide.get(sides[behind ? 0 : 1])!.push(end);
  }
  for (const [side, members] of bySide) {
    members.sort((a, b) => across(rect(a.other)) - across(rect(b.other)));
    members.forEach((end, index) => {
      const share = (index + 1) / (members.length + 1);
      const point = sideways
        ? {
            x: side === 'left' ? box.x : box.x + box.width,
            y: Math.round(box.y + share * box.height),
          }
        : {
            x: Math.round(box.x + share * box.width),
            y: side === 'top' ? box.y : box.y + box.height,
          };
      anchors.set(end.key, { side, point });
    });
  }
}

/** The side of each end of a card, diamond or dot: the ends that point most clearly first. */
function choose(
  node: ActivityNode,
  box: Rect,
  ends: readonly End[],
  diagram: Direction,
  rect: (id: string) => Rect,
  anchors: Map<string, Anchor>,
): void {
  const sideways = isHorizontal(diagram);
  // A card and a dot would rather be entered and left along the direction of the diagram.
  const lean = node.type === 'decision' ? 1 : 2;
  const towards = ends.map((end) => {
    const from = center(box);
    const to = center(rect(end.other));
    const x = (to.x - from.x) * (sideways ? lean : 1);
    const y = (to.y - from.y) * (sideways ? 1 : lean);
    const length = Math.hypot(x, y) || 1;
    const scores = SIDES.map((side) => (x * NORMALS[side].x + y * NORMALS[side].y) / length);
    const ahead = sideways ? to.x - from.x : to.y - from.y;
    const reversed = diagram === 'bottom-top' || diagram === 'right-left';
    const forward = (reversed ? -ahead : ahead) * (end.out ? 1 : -1) > 0;
    if (!forward && ahead !== 0) {
      // Both ends of a flow that leads back take the same side, the one its source is off to.
      const aside = (sideways ? from.y - to.y : from.x - to.x) * (end.out ? 1 : -1);
      const side: Side = sideways ? (aside < 0 ? 'top' : 'bottom') : aside < 0 ? 'left' : 'right';
      scores.forEach((score, i) => (scores[i] = SIDES[i] === side ? 1 : score / 2));
    }
    return { end, scores, forward, best: Math.max(...scores) };
  });
  // The flows that lead on take their sides first; those that lead back go to what is left.
  towards.sort((a, b) => Number(b.forward) - Number(a.forward) || b.best - a.best);

  const used = new Map<Side, { in: boolean; out: boolean }>();
  for (const { end, scores } of towards) {
    let chosen: Side = 'bottom';
    let least = Infinity;
    SIDES.forEach((side, i) => {
      const there = used.get(side);
      const opposite = end.out ? there?.in : there?.out;
      const crowded = node.type === 'decision' && end.out && there?.out;
      const cost = 1 - scores[i]! + (opposite ? 4 : 0) + (crowded ? 2 : 0);
      if (cost < least) [chosen, least] = [side, cost];
    });
    const there = used.get(chosen) ?? { in: false, out: false };
    used.set(chosen, { in: there.in || !end.out, out: there.out || end.out });
    anchors.set(end.key, { side: chosen, point: middleOf(box, chosen) });
  }
}

/** Keeps apart the ends on cards of the flows between the same two nodes. */
function shiftParallel(
  nodes: readonly ActivityNode[],
  flows: readonly ActivityFlow[],
  rect: (id: string) => Rect,
  anchors: Map<string, Anchor>,
): void {
  const cards = new Set(nodes.filter(({ type }) => type === 'action').map(({ id }) => id));
  for (const pair of byPair(flows).values()) {
    if (pair.length < 2) continue;
    pair.forEach((flow, index) => {
      const offset = (index - (pair.length - 1) / 2) * PARALLEL_GAP;
      for (const [key, id] of [
        [`from ${flow.id}`, flow.from],
        [`to ${flow.id}`, flow.to],
      ] as const) {
        const anchor = anchors.get(key);
        if (!anchor || !cards.has(id)) continue;
        const { side, point } = anchor;
        const level = side === 'top' || side === 'bottom';
        const { x, y, width, height } = rect(id);
        const within = (value: number, from: number, size: number) =>
          Math.round(Math.min(from + size - CORNER, Math.max(from + CORNER, value)));
        anchors.set(key, {
          side,
          point: level
            ? { x: within(point.x + offset, x, width), y: point.y }
            : { x: point.x, y: within(point.y + offset, y, height) },
        });
      }
    });
  }
}

/** The pieces of a line, as the room they take. */
const piecesOf = (points: readonly Point[]): Rect[] =>
  points.slice(1).map((b, i) => {
    const a = points[i]!;
    return {
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      width: Math.abs(a.x - b.x),
      height: Math.abs(a.y - b.y),
    };
  });

/** How many nodes a line of right angles runs through; along a border is not through. */
function crossed(points: readonly Point[], obstacles: RectIndex): number {
  const hit = new Set<Rect>();
  for (const piece of piecesOf(points)) obstacles.collect(piece, hit);
  return hit.size;
}

/** Whether a piece runs out of, or with `back` into, the side of an anchor. */
function square(from: Point, to: Point, { side }: Anchor): boolean {
  const normal = NORMALS[side];
  const x = to.x - from.x;
  const y = to.y - from.y;
  return x * normal.x + y * normal.y > 0 && x * normal.y === y * normal.x;
}

/** Whether a line leaves and enters square to the sides of its ends and crosses no node. */
function isClean(
  points: readonly Point[],
  start: Anchor,
  end: Anchor,
  obstacles: RectIndex,
): boolean {
  return (
    square(start.point, points[1]!, start) &&
    square(end.point, points[points.length - 2]!, end) &&
    crossed(points, obstacles) === 0
  );
}

/**
 * A line that leaves and enters square to its sides and goes between them along a channel: the one
 * through the fewest nodes, then the one with the fewest corners, then the shortest. So goes a flow
 * that leads back, around what lies between.
 */
function detour(
  start: Anchor,
  end: Anchor,
  offset: number,
  obstacles: RectIndex,
): readonly Point[] {
  const stub = ({ side, point }: Anchor): Point => ({
    x: point.x + NORMALS[side].x * AROUND,
    y: point.y + NORMALS[side].y * AROUND,
  });
  const a = stub(start);
  const b = stub(end);
  // What lies around the two ends; its borders say where a channel may run.
  const near = new Set<Rect>();
  obstacles.collect(
    {
      x: Math.min(a.x, b.x) - REACH,
      y: Math.min(a.y, b.y) - REACH,
      width: Math.abs(a.x - b.x) + 2 * REACH,
      height: Math.abs(a.y - b.y) + 2 * REACH,
    },
    near,
  );
  const aside = AROUND + Math.abs(offset);
  const channels = (rects: ReadonlySet<Rect>, at: 'x' | 'y', size: 'width' | 'height') => [
    ...new Set([
      Math.round((a[at] + b[at]) / 2 + offset),
      Math.min(a[at], b[at]) - Math.abs(offset),
      Math.max(a[at], b[at]) + Math.abs(offset),
      ...[...rects].flatMap((r) => [r[at] - aside, r[at] + r[size] + aside]),
    ]),
  ];

  let best: readonly Point[] = [start.point, a, b, end.point];
  let least = [Infinity, Infinity, Infinity];
  const take = (way: readonly Point[]) => {
    const points = simplified([start.point, a, ...way, b, end.point]);
    if (points.length < 2) return;
    if (!square(start.point, points[1]!, start)) return;
    if (!square(end.point, points[points.length - 2]!, end)) return;
    const length = piecesOf(points).reduce((sum, r) => sum + r.width + r.height, 0);
    const cost = [crossed(points, obstacles), points.length, length];
    const first = cost.findIndex((value, i) => value !== least[i]);
    if (first >= 0 && cost[first]! < least[first]!) [best, least] = [points, cost];
  };

  take([{ x: a.x, y: b.y }]);
  take([{ x: b.x, y: a.y }]);
  for (const x of channels(near, 'x', 'width')) {
    take([
      { x, y: a.y },
      { x, y: b.y },
    ]);
  }
  for (const y of channels(near, 'y', 'height')) {
    take([
      { x: a.x, y },
      { x: b.x, y },
    ]);
  }
  if (least[0] === 0) return best;

  // Two channels, along what is in the way of the best so far and along the two ends.
  const inTheWay = new Set<Rect>();
  for (const piece of piecesOf(best)) obstacles.collect(piece, inTheWay);
  for (const { x, y } of [start.point, end.point]) {
    obstacles.collect({ x: x - 1, y: y - 1, width: 2, height: 2 }, inTheWay);
  }
  for (const x of channels(inTheWay, 'x', 'width')) {
    for (const y of channels(inTheWay, 'y', 'height')) {
      take([
        { x: a.x, y },
        { x, y },
        { x, y: b.y },
      ]);
      take([
        { x, y: a.y },
        { x, y },
        { x: b.x, y },
      ]);
    }
  }
  return best;
}

/** Without doubled points and without points in the middle of a straight piece. */
function simplified(points: readonly Point[]): Point[] {
  const distinct = points.filter(
    (p, i) => i === 0 || p.x !== points[i - 1]!.x || p.y !== points[i - 1]!.y,
  );
  return distinct.filter((p, i) => {
    const before = distinct[i - 1];
    const after = distinct[i + 1];
    if (!before || !after) return true;
    return !(before.x === p.x && p.x === after.x) && !(before.y === p.y && p.y === after.y);
  });
}

/** A flow from a node to itself: out of the right side and back into the top. */
function loop(box: Rect, reach: number): Point[] {
  const right = middleOf(box, 'right');
  const top = middleOf(box, 'top');
  return [
    right,
    { x: right.x + reach, y: right.y },
    { x: right.x + reach, y: top.y - reach },
    { x: top.x, y: top.y - reach },
    top,
  ];
}

/**
 * Places beside a diamond, clear of its box: right and left of it, just above or below its middle so
 * that a flow out of a tip passes, then above and below, then farther away.
 */
function besideDiamond(box: Rect, size: Size): Place[] {
  const { x, y } = center(box);
  const aside = box.width / 2 + NAME_GAP + size.width / 2;
  const up = box.height / 2 + NAME_GAP + size.height / 2;
  const half = NAME_GAP + size.height / 2;
  const off = NAME_GAP + size.width / 2;
  const places = [
    [aside, -half],
    [aside, half],
    [-aside, -half],
    [-aside, half],
    [off, -up],
    [-off, -up],
    [off, up],
    [-off, up],
  ].map(([dx, dy]) => placeAt(x + dx!, y + dy!, size, 'middle'));
  return [...places, ...placesAround({ x, y }, size).filter((place) => !overlaps(place.box, box))];
}

function middleOf(box: Rect, side: Side): Point {
  const { x, y } = center(box);
  return {
    x: x + (NORMALS[side].x * box.width) / 2,
    y: y + (NORMALS[side].y * box.height) / 2,
  };
}

const center = ({ x, y, width, height }: Rect): Point => ({ x: x + width / 2, y: y + height / 2 });
