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
  placesBeside,
  type Point,
  type Rect,
  type Spacing,
} from '@gravionlabs/cartouche-format';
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
import { nextPlaces, type Room } from '../next-place';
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

/** Whether a new flow is expected to have a guard: one out of a decision. */
export function expectsGuard({ flows, nodes }: ActivityDiagram, id: string): boolean {
  const from = flows.find((f) => f.id === id)?.from;
  return nodes.some((n) => n.id === from && n.type === 'decision');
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
 * A new node where a flow was let go, in the lane there, with the flow to it; see {@link addNodeAt}.
 */
export function addNextNode(
  diagram: ActivityDiagram,
  { sourceId, type, at, gap }: NextNode,
): { diagram: ActivityDiagram; id?: string } {
  if (refusal(diagram, { sourceId })) return { diagram };
  return addNodeAt(diagram, type, { at, gap }, (added, id) => {
    const related = relate(added, { sourceId, targetId: id });
    return related.id === undefined ? undefined : related.diagram;
  });
}

/**
 * A new node with its middle at a point, in the lane there. Like a move, it first stores where
 * everything is. The node is moved on from where it would cover another one, and into its lane where
 * the layout would else move others to make room. `join` adds what comes with it; `undefined` when
 * that is refused.
 */
export function addNodeAt(
  diagram: ActivityDiagram,
  type: ActivityNodeType,
  { at, gap }: { readonly at: Point; readonly gap?: number },
  join: (added: ActivityDiagram, id: string) => ActivityDiagram | undefined = (added) => added,
): { diagram: ActivityDiagram; id?: string } {
  const before = LANES.rects(diagram);
  const pinned = withNodes(
    diagram,
    placeElements(diagram.nodes, ({ id }) => before.get(id)),
  );
  const { diagram: added, id } = addNewNode(pinned, type);
  if (id === undefined) return { diagram };
  const lane = dropTargetOf({ ...LANES, rects: () => before }, added, [id], at);
  const joined = join(changeActivityNode(added, id, { lane }), id);
  if (!joined) return { diagram };

  const placed = placing(diagram, joined, id, before);
  const places = nextPlaces(placed.size, at, placed.others, laneRoom(diagram, lane), gap);
  // In a lane too narrow for the node, the layout has to make room.
  return { diagram: placed.at(places.find(placed.keepsAll) ?? places.at(-1)!), id };
}

/** The types a node inserted into a flow can have: an end has nothing after it. */
export type InsertType = Exclude<NextType, 'final'>;

/** The node to insert into a flow. */
export interface InsertedNode {
  readonly type: InsertType;
  /** The middle of the line. */
  readonly at: Point;
  /** The gap of the grid the node goes on; unset without snapping. */
  readonly gap?: number;
}

/**
 * A new node in a flow, in the lane both ends are in: the flow leads to it, keeping all else, and a
 * new one leads from it to the old target. While no node has a position, none is stored. Else it
 * lies in the middle of the line, moved on from where it would cover another one.
 */
export function insertNode(
  diagram: ActivityDiagram,
  flowId: string,
  { type, at, gap }: InsertedNode,
): { diagram: ActivityDiagram; id?: string } {
  const flow = diagram.flows.find((f) => f.id === flowId);
  if (!flow) return { diagram };
  const laneOf = (id: string) => diagram.nodes.find((n) => n.id === id)?.lane;
  const lane = laneOf(flow.from) === laneOf(flow.to) ? laneOf(flow.from) : undefined;
  const arranged = isArranged(diagram);
  const before = LANES.rects(diagram);
  const pinned = arranged
    ? withNodes(
        diagram,
        placeElements(diagram.nodes, ({ id }) => before.get(id)),
      )
    : diagram;
  const { diagram: added, id } = addNewNode(pinned, type);
  if (id === undefined) return { diagram };
  const led = changeActivityFlow(changeActivityNode(added, id, { lane }), flowId, { to: id });
  const joined = relate(led, { sourceId: id, targetId: flow.to });
  if (led.flows === diagram.flows || joined.id === undefined) return { diagram };
  if (!arranged) return { diagram: joined.diagram, id };

  const placed = placing(diagram, joined.diagram, id, before);
  const places = nextPlaces(placed.size, at, placed.others, laneRoom(diagram, lane), gap);
  return { diagram: placed.at(places.find(placed.keepsAll) ?? places.at(-1)!), id };
}

/** Whether nothing leads out of the node. */
export const isEnd = ({ nodes }: ActivityDiagram, id: string): boolean =>
  nodes.some((n) => n.id === id && n.type === 'final');

/**
 * The next node after another one and in its lane, with the flow to it; from an end without one.
 * While no node has a position, none is stored. Else it lies ahead in the direction of the diagram,
 * or where else there is room, and nothing else moves.
 */
export function addNodeAfter(
  diagram: ActivityDiagram,
  sourceId: string,
  type: NextType = 'action',
): { diagram: ActivityDiagram; id?: string } {
  const source = diagram.nodes.find((n) => n.id === sourceId);
  if (!source) return { diagram };
  const arranged = isArranged(diagram);
  const before = LANES.rects(diagram);
  const pinned = arranged
    ? withNodes(
        diagram,
        placeElements(diagram.nodes, ({ id }) => before.get(id)),
      )
    : diagram;
  const { diagram: added, id } = addNewNode(pinned, type);
  if (id === undefined) return { diagram };
  // A lane the diagram does not have is left out by the edit; a refused flow changes nothing.
  const next = relate(changeActivityNode(added, id, { lane: source.lane }), {
    sourceId,
    targetId: id,
  }).diagram;
  if (!arranged) return { diagram: next, id };

  const placed = placing(diagram, next, id, before);
  const ahead = placesBeside(before.get(sourceId)!, placed.size, placed.others, {
    direction: diagram.direction ?? 'top-bottom',
  });
  const first = ahead[0]!;
  const middle = { x: first.x + first.width / 2, y: first.y + first.height / 2 };
  const places = [
    ...ahead,
    ...nextPlaces(placed.size, middle, placed.others, laneRoom(diagram, source.lane), undefined),
  ];
  return { diagram: placed.at(places.find(placed.keepsAll) ?? places.at(-1)!), id };
}

/**
 * What it takes to place the new node `id` of `next`, which is `diagram` with it: its size, the
 * other nodes where they are `before`, and whether a place keeps all of them there.
 */
function placing(
  diagram: ActivityDiagram,
  next: ActivityDiagram,
  id: string,
  before: ReadonlyMap<string, Rect>,
) {
  // The sizes with the flow, which can make the bar it comes from longer; the places from before, as
  // the new node, which has none yet, may have moved the lanes.
  const { elements } = layoutActivityDiagram(next);
  const others = diagram.nodes.map((node): Rect => {
    const { x, y } = before.get(node.id)!;
    return { ...elements.get(node.id)!, x, y };
  });
  const at = ({ x, y }: Point): ActivityDiagram =>
    withNodes(
      next,
      placeElements(next.nodes, (node) => (node.id === id ? { x, y } : undefined)),
    );
  const keepsAll = (place: Point) => {
    const { elements: now } = layoutActivityDiagram(at(place));
    const isAt = (of: string, { x, y }: Point) => now.get(of)!.x === x && now.get(of)!.y === y;
    return isAt(id, place) && diagram.nodes.every((node) => isAt(node.id, before.get(node.id)!));
  };
  return { size: elements.get(id)!, others, at, keepsAll };
}

/** Unset without lanes. The nodes in no lane come after the last one. */
function laneRoom(diagram: ActivityDiagram, lane: string | undefined): Room | undefined {
  const { lanes, outside } = layoutActivityDiagram(diagram);
  if (!lanes?.length) return undefined;
  const axis = isHorizontal(diagram.direction ?? 'top-bottom') ? 'y' : 'x';
  const endOf = (band: Rect) => band[axis] + (axis === 'x' ? band.width : band.height);
  const band = lanes.find(({ id }) => id === lane);
  if (band) return { axis, start: band[axis], end: endOf(band) };
  return { axis, start: outside?.[axis] ?? endOf(lanes.at(-1)!), end: Infinity };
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
