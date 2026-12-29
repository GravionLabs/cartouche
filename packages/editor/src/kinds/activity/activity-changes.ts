// What the gestures on the canvas do to an activity diagram; each is one call of
// `DocumentStore.apply`.
import {
  type ActivityDiagram,
  type ActivityNode,
  type ActivityNodeType,
  addActivityFlow,
  addActivityNode,
  changeActivityFlow,
  changeActivityNode,
  layoutActivityDiagram,
  removeActivityFlow,
  removeActivityNode,
  setActivityDirection,
  setActivitySpacing,
} from '@gravionlabs/cartouche-uml';
import {
  alignedPlaces,
  type Alignment,
  type Axis,
  type Direction,
  distributedPlaces,
  isHorizontal,
  overlaps,
  placesBeside,
  placesFor,
  type Point,
  type Rect,
  type Spacing,
} from '@gravionlabs/cartouche-format';
import { onDot } from '../../canvas/grid-preference';
import type { CanvasDrag, CanvasLink, CanvasMove, CanvasRelink } from '../../canvas/canvas-model';
import {
  arrangeableIn,
  arrangingMoves,
  type DropKind,
  dropTargetOf,
  markedTarget,
  movedElements,
  parentChangeTextOf,
  placeElements,
} from '../nested-changes';
import { laneName, nodeName, TYPE_TEXTS } from './activity-texts';

const withNodes = (diagram: ActivityDiagram, nodes: readonly ActivityNode[]): ActivityDiagram =>
  nodes === diagram.nodes ? diagram : { ...diagram, nodes };

/** Stores where nodes were moved to; see {@link movedElements}. */
export function moveElements(
  diagram: ActivityDiagram,
  moves: readonly CanvasMove[],
): ActivityDiagram {
  const { elements } = layoutActivityDiagram(diagram);
  return withNodes(diagram, movedElements(diagram.nodes, elements, moves));
}

/** A lane or a node, to find the lane a node is dragged into as for elements inside others. */
interface LaneElement {
  readonly id: string;
  readonly parent?: string;
  readonly node?: ActivityNode;
  readonly name?: string;
}

/** The lanes as what takes nodes: each node lies in its lane. */
const LANES: DropKind<ActivityDiagram, LaneElement> = {
  elements: ({ lanes = [], nodes }) => [
    ...lanes.map(({ id, name }) => ({ id, name })),
    ...nodes.map((node) => ({ id: node.id, parent: node.lane, node })),
  ],
  rects: (diagram) => {
    const { elements, lanes = [] } = layoutActivityDiagram(diagram);
    return new Map([...elements, ...lanes.map((band): [string, Rect] => [band.id, band])]);
  },
  mayHold: (parent, element) => !parent.node && !!element.node,
  nameOf: ({ node, name = '' }) => (node ? nodeName(node) : `lane ${laneName({ name })}`),
};

/** The lane to mark while these are dragged: the one that would get one of them. */
export const markedLane = (diagram: ActivityDiagram, drag: CanvasDrag): string | undefined =>
  markedTarget(LANES, diagram, drag);

/**
 * Stores a drag or a move with the keyboard: the positions, and the lane each moved node now is in,
 * with what a screen reader is told about that. The nodes of a drag all go to the lane under the
 * pointer; without a pointer each goes to the lane its middle is moved to. In the strip and outside
 * all lanes a node has no lane. A diagram without lanes keeps what its nodes name.
 */
export function dropElements(
  diagram: ActivityDiagram,
  moves: readonly CanvasMove[],
): { readonly diagram: ActivityDiagram; readonly message?: string } {
  const moved = moveElements(diagram, moves);
  if (!diagram.lanes?.length) return { diagram: moved };

  // Laid out once, however many nodes are moved.
  const rects = LANES.rects(diagram);
  const lanes = { ...LANES, rects: () => rects };
  /** The moved nodes by the lane they go to. */
  const targets = new Map<string | undefined, string[]>();
  for (const { id, position, at } of moves) {
    const rect = rects.get(id);
    if (!rect || !diagram.nodes.some((n) => n.id === id)) continue;
    // A node that is put down where it was stays in its lane.
    if (!at && Math.round(position.x) === rect.x && Math.round(position.y) === rect.y) continue;
    const point = at ?? { x: position.x + rect.width / 2, y: position.y + rect.height / 2 };
    const lane = dropTargetOf(lanes, diagram, [id], point);
    const going = targets.get(lane);
    if (going) going.push(id);
    else targets.set(lane, [id]);
  }

  let next = moved;
  const messages: string[] = [];
  for (const [lane, ids] of targets) {
    for (const id of ids) next = changeActivityNode(next, id, { lane });
    const message = parentChangeTextOf(lanes, diagram, ids, lane);
    if (message) messages.push(message);
  }
  return { diagram: next, ...(messages.length > 0 ? { message: messages.join(', ') } : {}) };
}

/**
 * Puts the nodes among `ids` into a lane, `undefined` for none, with what a screen reader is told.
 */
export function setLane(
  diagram: ActivityDiagram,
  ids: readonly string[],
  lane: string | undefined,
): { readonly diagram: ActivityDiagram; readonly message?: string } {
  const next = ids.reduce((model, id) => changeActivityNode(model, id, { lane }), diagram);
  if (next === diagram) return { diagram };
  // Taking away a lane the diagram does not have moves a node out of none.
  const changed = next.nodes.filter((node, i) => node !== diagram.nodes[i]);
  const who = changed.length === 1 ? `${nodeName(changed[0]!)} is` : `${changed.length} nodes are`;
  return {
    diagram: next,
    message: parentChangeTextOf(LANES, diagram, ids, lane) ?? `${who} in no lane`,
  };
}

/** Removes the flows, and the nodes with all their flows. */
export function removeElements(diagram: ActivityDiagram, ids: readonly string[]): ActivityDiagram {
  return ids.reduce((next, id) => removeActivityFlow(removeActivityNode(next, id), id), diagram);
}

/** Why no flow may lead from the one node to the other; `undefined` if it may. */
export function refusal(
  { nodes }: ActivityDiagram,
  { sourceId, targetId }: Partial<CanvasLink>,
): string | undefined {
  const type = (id: string | undefined) => nodes.find((n) => n.id === id)?.type;
  if (type(sourceId) === 'final') return 'nothing leads out of an end';
  if (type(targetId) === 'initial') return 'nothing leads into a start';
  return undefined;
}

/** A flow from the source to the target of a drawn line. */
export function relate(
  diagram: ActivityDiagram,
  { sourceId, targetId }: CanvasLink,
): { diagram: ActivityDiagram; id?: string } {
  const next = addActivityFlow(diagram, { from: sourceId, to: targetId });
  return next === diagram ? { diagram } : { diagram: next, id: next.flows.at(-1)?.id };
}

/** A flow whose end was dragged to another node. */
export function moveFlowEnd(
  diagram: ActivityDiagram,
  { id, sourceId, targetId }: CanvasRelink,
): ActivityDiagram {
  return changeActivityFlow(diagram, id, { from: sourceId, to: targetId });
}

/** A new node; an action gets a name no node has. */
export function addNewNode(
  diagram: ActivityDiagram,
  type: ActivityNodeType = 'action',
): { diagram: ActivityDiagram; id?: string } {
  let name: string | undefined;
  if (type === 'action') {
    const names = new Set(diagram.nodes.map((n) => n.name));
    name = 'Action';
    for (let n = 2; names.has(name); n++) name = `Action${n}`;
  }
  const next = addActivityNode(diagram, { type, ...(name === undefined ? {} : { name }) });
  return next === diagram ? { diagram } : { diagram: next, id: next.nodes.at(-1)?.id };
}

/** The start of an empty diagram. */
export const addStartNode = (diagram: ActivityDiagram) => addNewNode(diagram, 'initial');

/**
 * A new action beside a node and in its lane: to the right, else below, left or above, where it
 * covers no node. Like a move, it first stores where everything is, so that nothing else is arranged
 * anew.
 */
export function addActionBeside(
  diagram: ActivityDiagram,
  beside: string,
): { diagram: ActivityDiagram; id?: string } {
  const neighbor = diagram.nodes.find((n) => n.id === beside);
  if (!neighbor) return { diagram };
  const { elements } = layoutActivityDiagram(diagram);
  const pinned = withNodes(
    diagram,
    placeElements(diagram.nodes, ({ id }) => elements.get(id)),
  );
  const { diagram: added, id } = addNewNode(pinned);
  if (id === undefined) return { diagram };
  const [place] = placesBeside(
    elements.get(beside)!,
    layoutActivityDiagram(added).elements.get(id)!,
    diagram.nodes.map((n) => elements.get(n.id)!),
  );
  const nodes = placeElements(added.nodes, (node) => (node.id === id ? place : undefined));
  // A lane the diagram does not have is left out by the edit.
  return { diagram: changeActivityNode(withNodes(added, nodes), id, { lane: neighbor.lane }), id };
}

/** The types a flow can lead to in a new node, the most common one first. */
export type NextType = Exclude<ActivityNodeType, 'initial'>;

/** The node to add at the end of a flow that was let go where nothing is. */
export interface NextNode {
  /** Where the flow begins. */
  readonly sourceId: string;
  readonly type: NextType;
  /** Where the pointer let go: the middle of the node, and what says its lane. */
  readonly at: Point;
  /** The gap of the grid the node goes on; unset without snapping. */
  readonly gap?: number;
}

/**
 * A new node where a flow was let go, in the lane there, with the flow to it. Like a move, it first
 * stores where everything is. The node is moved on from where it would cover another one, and into
 * its lane where the layout would else move others to make room.
 */
export function addNextNode(
  diagram: ActivityDiagram,
  { sourceId, type, at, gap }: NextNode,
): { diagram: ActivityDiagram; id?: string } {
  if (refusal(diagram, { sourceId })) return { diagram };
  const before = LANES.rects(diagram);
  const pinned = withNodes(
    diagram,
    placeElements(diagram.nodes, ({ id }) => before.get(id)),
  );
  const { diagram: added, id } = addNewNode(pinned, type);
  if (id === undefined) return { diagram };
  const lane = dropTargetOf({ ...LANES, rects: () => before }, added, [id], at);
  const related = relate(changeActivityNode(added, id, { lane }), { sourceId, targetId: id });
  if (related.id === undefined) return { diagram };

  // The sizes with the flow, which can make the bar it comes from longer; the places from before, as
  // the new node, which has none yet, may have moved the lanes.
  const { elements } = layoutActivityDiagram(related.diagram);
  const others = diagram.nodes.map((node): Rect => {
    const { x, y } = before.get(node.id)!;
    return { ...elements.get(node.id)!, x, y };
  });
  const size = elements.get(id)!;
  const placed = ({ x, y }: Point): ActivityDiagram =>
    withNodes(
      related.diagram,
      placeElements(related.diagram.nodes, (node) => (node.id === id ? { x, y } : undefined)),
    );
  const places = nextPlaces(size, at, others, laneRoom(diagram, lane), gap);
  const keepsAll = (place: Point) => {
    const { elements: now } = layoutActivityDiagram(placed(place));
    const isAt = (of: string, { x, y }: Point) => now.get(of)!.x === x && now.get(of)!.y === y;
    return isAt(id, place) && diagram.nodes.every((node) => isAt(node.id, before.get(node.id)!));
  };
  // In a lane too narrow for the node, the layout has to make room.
  return { diagram: placed(places.find(keepsAll) ?? places.at(-1)!), id };
}

/** From where to where a new node of this lane, `undefined` for none, may reach across the flow. */
interface LaneRoom {
  readonly axis: 'x' | 'y';
  readonly start: number;
  readonly end: number;
}

/** How far apart, and how many at most, the places tried in a lane are. */
const LANE_STEP = 10;
const LANE_STEPS = 24;

/** Unset without lanes. The nodes in no lane come after the last one. */
function laneRoom(diagram: ActivityDiagram, lane: string | undefined): LaneRoom | undefined {
  const { lanes, outside } = layoutActivityDiagram(diagram);
  if (!lanes?.length) return undefined;
  const axis = isHorizontal(diagram.direction ?? 'top-bottom') ? 'y' : 'x';
  const endOf = (band: Rect) => band[axis] + (axis === 'x' ? band.width : band.height);
  const band = lanes.find(({ id }) => id === lane);
  if (band) return { axis, start: band[axis], end: endOf(band) };
  return { axis, start: outside?.[axis] ?? endOf(lanes.at(-1)!), end: Infinity };
}

/**
 * Places for a node of this size around `at` that cover none of the others, the nearest first, on
 * the grid with a `gap`; the last one is that inside the lane, in the middle of one too narrow for it.
 */
function nextPlaces(
  { width, height }: Rect,
  at: Point,
  others: readonly Rect[],
  room: LaneRoom | undefined,
  gap: number | undefined,
): readonly Point[] {
  const snap = (value: number, round = Math.round) =>
    gap === undefined ? Math.round(value) : onDot(value, gap, round);
  const free = ({ x, y }: Point) => !others.some((o) => overlaps({ x, y, width, height }, o));
  const around = (start: Point): Point[] =>
    placesFor({ ...start, width, height }, others, undefined, {
      x: start.x + width / 2,
      y: start.y + height / 2,
    })
      .map(({ x, y }) => ({ x: snap(x), y: snap(y) }))
      .filter(free);
  const wanted = { x: at.x - width / 2, y: at.y - height / 2 };
  const start = { x: snap(wanted.x), y: snap(wanted.y) };
  const distance = ({ x, y }: Point) => Math.hypot(x - start.x, y - start.y);
  const nearestFirst = (places: readonly Point[]) =>
    [...new Map(places.map((place) => [`${place.x} ${place.y}`, place])).values()].sort(
      (a, b) => distance(a) - distance(b),
    );
  if (!room) return [...nearestFirst(around(start)), start];

  const { axis } = room;
  const last = room.end - (axis === 'x' ? width : height);
  const inside =
    last < room.start
      ? (room.start + last) / 2
      : Math.min(Math.max(wanted[axis], room.start), last);
  // A node farther into an empty lane can push the lanes after it, so also those nearer its start.
  const back = Math.max(inside - room.start, 0);
  const step = Math.max(gap ?? LANE_STEP, back / LANE_STEPS);
  const tried = Array.from({ length: Math.floor(back / step) + 1 }, (_, i) => inside - i * step);
  const across = new Set(
    [...tried, room.start].flatMap((value) => [snap(value, Math.ceil), snap(value, Math.floor)]),
  );
  const inLane = [...across].flatMap((value) => around({ ...start, [axis]: value }));
  const [middle] = around({ ...start, [axis]: snap(inside) });
  return [...nearestFirst([...around(start), ...inLane]), middle ?? start];
}

/** Nothing changes for an empty name of an action; a decision loses its name. */
export function renameNode(diagram: ActivityDiagram, id: string, name: string): ActivityDiagram {
  return changeActivityNode(diagram, id, { name: name.trim() || undefined });
}

/**
 * What giving a node another type takes away, as a question to ask before; `undefined` if it takes
 * nothing.
 */
export function typeChangeLoss(
  diagram: ActivityDiagram,
  id: string,
  type: ActivityNodeType,
): string | undefined {
  const next = changeActivityNode(diagram, id, { type });
  if (next === diagram) return undefined;
  const name = diagram.nodes.find((n) => n.id === id)?.name;
  const flows = diagram.flows.length - next.flows.length;
  const lost = [
    name !== undefined && next.nodes.find((n) => n.id === id)?.name === undefined
      ? `its name "${name.replace(/\s*\n\s*/g, ' ')}"`
      : '',
    flows === 0
      ? ''
      : `${flows === 1 ? 'the flow' : `the ${flows} flows`} ${type === 'initial' ? 'into' : 'out of'} it`,
  ].filter(Boolean);
  return lost.length === 0
    ? undefined
    : `As ${TYPE_TEXTS[type].toLowerCase()} the node loses ${lost.join(' and ')}.`;
}

/** The selected nodes, which can be aligned and distributed. */
export const arrangeable = ({ nodes }: ActivityDiagram, ids: readonly string[]) =>
  arrangeableIn(nodes, ids);

export function alignNodes(
  diagram: ActivityDiagram,
  ids: readonly string[],
  alignment: Alignment,
): ActivityDiagram {
  return arrange(diagram, ids, 2, (rects) => alignedPlaces(rects, alignment));
}

export function distributeNodes(
  diagram: ActivityDiagram,
  ids: readonly string[],
  axis: Axis,
): ActivityDiagram {
  return arrange(diagram, ids, 3, (rects) => distributedPlaces(rects, axis));
}

function arrange(
  diagram: ActivityDiagram,
  ids: readonly string[],
  least: number,
  places: (rects: readonly Rect[]) => readonly Point[],
): ActivityDiagram {
  const { elements } = layoutActivityDiagram(diagram);
  return moveElements(diagram, arrangingMoves(diagram.nodes, elements, ids, least, places));
}

/** Choosing what holds already is no change. */
export function setDirection(diagram: ActivityDiagram, direction: Direction): ActivityDiagram {
  return direction === (diagram.direction ?? 'top-bottom')
    ? diagram
    : setActivityDirection(diagram, direction);
}

/** `normal` is stored as no value. */
export function setSpacing(diagram: ActivityDiagram, spacing: Spacing): ActivityDiagram {
  if (spacing === (diagram.spacing ?? 'normal')) return diagram;
  return setActivitySpacing(diagram, spacing === 'normal' ? undefined : spacing);
}

/** Whether a node has a given position. */
export const isArranged = ({ nodes }: ActivityDiagram): boolean => nodes.some((n) => n.position);

/** Sets the guard of a flow as typed, without its brackets; an empty one removes it. */
export function changeGuard(diagram: ActivityDiagram, id: string, guard: string): ActivityDiagram {
  const flow = diagram.flows.find((f) => f.id === id);
  if (!flow || guard === (flow.guard ?? '')) return diagram;
  return changeActivityFlow(diagram, id, { guard: guard.trim() });
}
