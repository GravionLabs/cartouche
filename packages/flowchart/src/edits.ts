// The changes of a flowchart as pure functions. Each returns a new flowchart and leaves its input
// unchanged; when nothing changes, e.g. for an unknown id, it returns the flowchart it got. An added
// node or line is the last of its list. None makes a flowchart that the reader refuses, or a new
// error among the findings: one that has such a mistake can still be edited and repaired. The same
// rules as in packages/c4/src/edits.ts, which this package may not import (ADR 0001).

import {
  alignedPlaces,
  type Alignment,
  ancestorsOf,
  type Axis,
  type Direction,
  distributedPlaces,
  isNodeColor,
  nestingOf,
  type Point,
  type Rect,
  roundPoint,
  type Spacing,
  annotationIds,
} from '@gravionlabs/cartouche-format';
import type { Flowchart, FlowchartLine, FlowchartNode } from './model';
import { holdsNodes, linesIntoOwnGroup } from './rules';

/** A node or group to add; its type is `node` if not said. */
export type NewFlowchartNode = Omit<FlowchartNode, 'id' | 'type' | 'shape'> & {
  readonly type?: FlowchartNode['type'];
  /** `process` is the default and is not stored. */
  readonly shape?: FlowchartNode['shape'] | 'process';
};
export type NewFlowchartLine = Omit<FlowchartLine, 'id'>;

/**
 * Fields to set; a field set to `undefined` is removed, unless the node needs it. A node is moved
 * with `moveFlowchartNode` and put into a group with `setFlowchartParent`.
 */
export type FlowchartNodeChanges = {
  readonly [K in Exclude<keyof NewFlowchartNode, 'position' | 'parent'>]?:
    | NewFlowchartNode[K]
    | undefined;
};
export type FlowchartLineChanges = {
  readonly [K in keyof NewFlowchartLine]?: NewFlowchartLine[K] | undefined;
};

/** Where each node is drawn, by its id; the layout of a flowchart. */
export type FlowchartRects = (flowchart: Flowchart) => ReadonlyMap<string, Rect>;

/**
 * A node needs a text. A parent has to be a group; it loses its position. A shape of a group is left
 * out.
 */
export function addFlowchartNode(flowchart: Flowchart, fields: NewFlowchartNode): Flowchart {
  const type = fields.type ?? 'node';
  const { text, parent } = fields;
  if (!text || (parent && !isGroup(flowchart, parent))) return flowchart;
  const id = newId(flowchart, slug(text) || type);
  const added = changed<FlowchartNode>(
    { id, type, text },
    { ...fields, type, ...onlyOfNodes(type) },
  );
  return withoutPositionsOfHolding({ ...flowchart, nodes: [...flowchart.nodes, added] });
}

/**
 * A new text keeps the id; a change that would remove it keeps the text. A group that holds
 * something stays a group. A node that becomes a group loses its shape, and the lines to what lies
 * in it.
 */
export function changeFlowchartNode(
  flowchart: Flowchart,
  id: string,
  changes: FlowchartNodeChanges,
): Flowchart {
  const node = flowchart.nodes.find((n) => n.id === id);
  if (!node) return flowchart;
  const type = changes.type || node.type;
  if (type !== node.type && holdsNodes(node.type) && flowchart.nodes.some((n) => n.parent === id)) {
    return flowchart;
  }
  const next = changed(node, { ...changes, type, ...onlyOfNodes(type) });
  if (next === node) return flowchart;
  const nodes = flowchart.nodes.map((n) => (n === node ? next : n));
  if (type === node.type) return { ...flowchart, nodes };
  const before = new Set(linesIntoOwnGroup(flowchart.nodes, flowchart.lines));
  const dropped = new Set(linesIntoOwnGroup(nodes, flowchart.lines).filter((l) => !before.has(l)));
  return withoutPositionsOfHolding({
    ...flowchart,
    nodes,
    lines: dropped.size > 0 ? flowchart.lines.filter((l) => !dropped.has(l)) : flowchart.lines,
  });
}

/**
 * Moves the node or group, and what lies in it, by the offset `by`. A group that others lie in has
 * no position of its own, so only theirs change. `places` says where nodes without a position are
 * drawn; one that is neither there nor has a position stays with the automatic layout.
 */
export function moveFlowchartNode(
  flowchart: Flowchart,
  id: string,
  by: Point,
  places: ReadonlyMap<string, Point> = new Map(),
): Flowchart {
  if (!isFinitePoint(by)) return flowchart;
  const offset = roundPoint(by);
  if (offset.x === 0 && offset.y === 0) return flowchart;
  const moved = withNodesInside(flowchart, id);
  const holding = holdingGroups(flowchart);
  const nodes = flowchart.nodes.map((n) => {
    if (!moved.has(n.id) || holding.has(n.id)) return n;
    const from = n.position ?? places.get(n.id);
    if (!from) return n;
    return changed(n, { position: { x: within(from.x + offset.x), y: within(from.y + offset.y) } });
  });
  return same(nodes, flowchart.nodes) ? flowchart : { ...flowchart, nodes };
}

/**
 * Puts the nodes and groups into a group, or with `undefined` out of the one they lie in. Their
 * positions stay. One that lies in another of them stays in it. Nothing changes unless the parent is
 * among `allowedFlowchartParents`.
 */
export function setFlowchartParent(
  flowchart: Flowchart,
  ids: string | readonly string[],
  parent: string | undefined,
): Flowchart {
  if (parent && !allowedFlowchartParents(flowchart, ids).some(({ id }) => id === parent)) {
    return flowchart;
  }
  const nodes = withParent(flowchart, outermost(flowchart, ids), parent || undefined);
  if (same(nodes, flowchart.nodes)) return flowchart;
  return withoutPositionsOfHolding({ ...flowchart, nodes });
}

/**
 * The groups that `setFlowchartParent` accepts for these, in their order: none of them or inside
 * them, and none that a line would then join with something inside it.
 */
export function allowedFlowchartParents(
  flowchart: Flowchart,
  ids: string | readonly string[],
): readonly FlowchartNode[] {
  const moved = outermost(flowchart, ids);
  if (moved.length === 0) return [];
  const inside = new Set(moved.flatMap(({ id }) => [...withNodesInside(flowchart, id)]));
  const before = new Set(linesIntoOwnGroup(flowchart.nodes, flowchart.lines));
  return flowchart.nodes.filter(
    (group) =>
      holdsNodes(group.type) &&
      !inside.has(group.id) &&
      linesIntoOwnGroup(withParent(flowchart, moved, group.id), flowchart.lines).every((l) =>
        before.has(l),
      ),
  );
}

/**
 * Puts the nodes and groups into a new group, which lies in the innermost group that they all lie
 * in. The group needs a text.
 */
export function groupFlowchartNodes(
  flowchart: Flowchart,
  ids: readonly string[],
  fields: Pick<NewFlowchartNode, 'text' | 'color'>,
): Flowchart {
  const chosen = outermost(flowchart, ids);
  if (chosen.length === 0 || !fields.text) return flowchart;
  const nesting = nestingOf(flowchart.nodes);
  const around = chosen.map(({ id }) => ancestorsOf(nesting, id));
  const parent = around[0]!.find(
    (a) => isGroup(flowchart, a) && around.every((others) => others.includes(a)),
  );
  const added = addFlowchartNode(flowchart, {
    ...fields,
    type: 'group',
    ...(parent === undefined ? {} : { parent }),
  });
  const group = added.nodes.at(-1)!.id;
  return withoutPositionsOfHolding({ ...added, nodes: withParent(added, chosen, group) });
}

/** Takes a group apart: what lies in it moves to its parent; the group and its lines are removed. */
export function ungroupFlowchartNodes(flowchart: Flowchart, id: string): Flowchart {
  return isGroup(flowchart, id) ? removeFlowchartNode(flowchart, id) : flowchart;
}

/**
 * Brings two or more nodes to the left, right, top or bottom edge of the outermost of them, or to
 * the middle between these edges; see {@link arrange}.
 */
export function alignFlowchartNodes(
  flowchart: Flowchart,
  ids: readonly string[],
  alignment: Alignment,
  layout: FlowchartRects,
): Flowchart {
  return arrange(flowchart, ids, 2, layout, (rects) => alignedPlaces(rects, alignment));
}

/** Spreads three or more nodes between the outermost edges, with the same gap in between. */
export function distributeFlowchartNodes(
  flowchart: Flowchart,
  ids: readonly string[],
  axis: Axis,
  layout: FlowchartRects,
): Flowchart {
  return arrange(flowchart, ids, 3, layout, (rects) => distributedPlaces(rects, axis));
}

/** Removes the node or group and its lines; what lies in it moves to its parent. */
export function removeFlowchartNode(flowchart: Flowchart, id: string): Flowchart {
  const removed = flowchart.nodes.find((n) => n.id === id);
  if (!removed) return flowchart;
  // A parent that was the node itself, where it lay in itself, is gone with it.
  const outer = removed.parent === id ? undefined : removed.parent;
  const nodes = flowchart.nodes
    .filter((n) => n !== removed)
    .map((n) =>
      // Not into itself, as where two lie in each other.
      n.parent === id ? changed(n, { parent: outer === n.id ? undefined : outer }) : n,
    );
  const lines = flowchart.lines.filter((l) => l.from !== id && l.to !== id);
  return withoutPositionsOfHolding({
    ...flowchart,
    nodes,
    lines: same(lines, flowchart.lines) ? flowchart.lines : lines,
  });
}

/** Both ends have to be there, and neither may be a group around the other. */
export function addFlowchartLine(flowchart: Flowchart, fields: NewFlowchartLine): Flowchart {
  const { from, to } = fields;
  const source = flowchart.nodes.find((n) => n.id === from);
  const target = flowchart.nodes.find((n) => n.id === to);
  if (!source || !target) return flowchart;
  const name = [source, target].map((n) => slug(n.text) || n.type).join('-');
  const added = changed<FlowchartLine>({ id: newId(flowchart, name), from, to }, fields);
  if (linesIntoOwnGroup(flowchart.nodes, [added]).length > 0) return flowchart;
  return { ...flowchart, lines: [...flowchart.lines, added] };
}

/**
 * A new end has to be there, and the line must not then join a group with something inside it. An
 * end that was wrong may stay so, to repair one end after the other.
 */
export function changeFlowchartLine(
  flowchart: Flowchart,
  id: string,
  changes: FlowchartLineChanges,
): Flowchart {
  const line = flowchart.lines.find((l) => l.id === id);
  if (!line) return flowchart;
  const next = changed(line, changes);
  if (next === line) return flowchart;
  const ends = (['from', 'to'] as const).filter((end) => next[end] !== line[end]);
  if (ends.some((end) => !flowchart.nodes.some((n) => n.id === next[end]))) return flowchart;
  if (ends.length > 0 && linesIntoOwnGroup(flowchart.nodes, [next]).length > 0) return flowchart;
  return { ...flowchart, lines: flowchart.lines.map((l) => (l === line ? next : l)) };
}

/** Puts the line to the place `to` of the list; a place outside the list changes nothing. */
export function moveFlowchartLine(flowchart: Flowchart, id: string, to: number): Flowchart {
  const from = flowchart.lines.findIndex((l) => l.id === id);
  if (from < 0 || from === to || !Number.isInteger(to)) return flowchart;
  if (to < 0 || to >= flowchart.lines.length) return flowchart;
  const lines = [...flowchart.lines];
  lines.splice(to, 0, ...lines.splice(from, 1));
  return { ...flowchart, lines };
}

export function removeFlowchartLine(flowchart: Flowchart, id: string): Flowchart {
  const lines = flowchart.lines.filter((l) => l.id !== id);
  return lines.length === flowchart.lines.length ? flowchart : { ...flowchart, lines };
}

/** Leaves the place of every node to the automatic layout. */
export function clearFlowchartPositions(flowchart: Flowchart): Flowchart {
  const nodes = flowchart.nodes.map((n) => changed(n, { position: undefined }));
  return same(nodes, flowchart.nodes) ? flowchart : { ...flowchart, nodes };
}

/** `undefined` unsets the direction. */
export function setFlowchartDirection(
  flowchart: Flowchart,
  direction: Direction | undefined,
): Flowchart {
  return changed(flowchart, { direction });
}

/** `undefined` unsets the spacing. */
export function setFlowchartSpacing(flowchart: Flowchart, spacing: Spacing | undefined): Flowchart {
  return changed(flowchart, { spacing });
}

/**
 * Moves the nodes among `ids` to where `place` puts them, if at least `least` of them lie in none of
 * the others and these all have the same parent; what lies in one goes with it. The automatic layout
 * would arrange the rest anew around what has a position, so a move also stores where every other
 * node is.
 */
function arrange(
  flowchart: Flowchart,
  ids: readonly string[],
  least: number,
  layout: FlowchartRects,
  place: (rects: readonly Rect[]) => readonly Point[],
): Flowchart {
  const chosen = outermost(flowchart, ids);
  const { parentOf } = nestingOf(flowchart.nodes);
  if (chosen.length < least || new Set(chosen.map(({ id }) => parentOf.get(id))).size > 1) {
    return flowchart;
  }
  const drawn = layout(flowchart);
  const rects = chosen.map(({ id }) => drawn.get(id)!);
  const offsets = new Map<string, Point>();
  place(rects).forEach((point, i) => {
    const to = roundPoint(point);
    const by = { x: to.x - rects[i]!.x, y: to.y - rects[i]!.y };
    if (by.x === 0 && by.y === 0) return;
    for (const id of withNodesInside(flowchart, chosen[i]!.id)) offsets.set(id, by);
  });
  if (offsets.size === 0) return flowchart;

  const holding = holdingGroups(flowchart);
  const nodes = flowchart.nodes.map((n) => {
    const by = offsets.get(n.id);
    if (holding.has(n.id) || (!by && n.position)) return n;
    const { x, y } = drawn.get(n.id)!;
    return changed(n, { position: { x: x + (by?.x ?? 0), y: y + (by?.y ?? 0) } });
  });
  return { ...flowchart, nodes };
}

/** The nodes among `ids` that lie in no other of them, in the order of the flowchart. */
function outermost(
  { nodes }: Flowchart,
  ids: string | readonly string[],
): readonly FlowchartNode[] {
  const chosen = new Set(typeof ids === 'string' ? [ids] : ids);
  const nesting = nestingOf(nodes);
  return nodes.filter(
    ({ id }) => chosen.has(id) && !ancestorsOf(nesting, id).some((a) => chosen.has(a)),
  );
}

/** The nodes of the flowchart, those `moved` with this parent. */
function withParent(
  { nodes }: Flowchart,
  moved: readonly FlowchartNode[],
  parent: string | undefined,
): readonly FlowchartNode[] {
  const chosen = new Set(moved.map(({ id }) => id));
  return nodes.map((n) => (chosen.has(n.id) ? changed(n, { parent }) : n));
}

/** Without these a node or line cannot be read again. */
const REQUIRED_OF_NODE: readonly string[] = ['type', 'text'];
const REQUIRED_OF_LINE: readonly string[] = ['from', 'to'];

/**
 * The element with the changes, in the form the reader gives it (parse.ts): unset rather than empty
 * or the shape `process`, whole numbers. The element itself when that changes nothing.
 */
function changed<T extends object>(element: T, changes: object): T {
  const result: Record<string, unknown> = { ...(element as Record<string, unknown>) };
  const required = 'from' in result ? REQUIRED_OF_LINE : REQUIRED_OF_NODE;
  let differs = false;
  for (const [key, given] of Object.entries(changes)) {
    if (key === 'id') continue;
    if (required.includes(key) && !given) continue;
    if (key === 'color' && given && !isNodeColor(given)) continue;
    if (key === 'position' && given && !isFinitePoint(given as Point)) continue;
    const value =
      given === '' || (key === 'shape' && given === 'process')
        ? undefined
        : key === 'position' && given
          ? roundPoint(given as Point)
          : given;
    if (equal(result[key], value)) continue;
    differs = true;
    if (value === undefined) delete result[key];
    else result[key] = value;
  }
  return differs ? (result as T) : element;
}

/** Unsets what a group does not have. */
const onlyOfNodes = (type: FlowchartNode['type']): object =>
  holdsNodes(type) ? { shape: undefined } : {};

/** The same content; the only objects among the values are points. */
function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  return (a as Point).x === (b as Point).x && (a as Point).y === (b as Point).y;
}

const isFinitePoint = ({ x, y }: Point): boolean => Number.isFinite(x) && Number.isFinite(y);

/** Keeps a position that was moved far within the numbers that stay exact. */
const within = (value: number): number =>
  Math.min(Number.MAX_SAFE_INTEGER, Math.max(-Number.MAX_SAFE_INTEGER, value));

/** Whether two lists hold the same elements, by identity. */
const same = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a.length === b.length && a.every((item, i) => item === b[i]);

const isGroup = ({ nodes }: Flowchart, id: string): boolean =>
  nodes.some((n) => n.id === id && holdsNodes(n.type));

/** The id and those of all nodes that lie in it, however deep; safe for a circle of parents. */
function withNodesInside({ nodes }: Flowchart, id: string): ReadonlySet<string> {
  const found = new Set([id]);
  // A set is iterated including what is added during the loop.
  for (const holder of found) {
    for (const n of nodes) if (n.parent === holder) found.add(n.id);
  }
  return found;
}

/** The groups that others lie in: the reader refuses a position of one. */
function holdingGroups({ nodes }: Flowchart): ReadonlySet<string> {
  const parents = new Set(nodes.map(({ parent }) => parent));
  return new Set(nodes.filter((n) => holdsNodes(n.type) && parents.has(n.id)).map(({ id }) => id));
}

function withoutPositionsOfHolding(flowchart: Flowchart): Flowchart {
  const holding = holdingGroups(flowchart);
  const nodes = flowchart.nodes.map((n) =>
    holding.has(n.id) ? changed(n, { position: undefined }) : n,
  );
  return { ...flowchart, nodes };
}

/** A text as part of an id: lower case, letters and digits of any script, words joined by `-`. */
const slug = (text: string): string =>
  text
    .normalize('NFKD')
    // The accents that NFKD splits off Latin, Greek and Cyrillic letters.
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');

/**
 * `base`, or `base-2`, `base-3` and so on: an id no node or line has. Ids that are only referred to
 * are taken too, so that a new node does not silently repair a dangling reference.
 */
function newId(flowchart: Flowchart, base: string): string {
  const { nodes, lines } = flowchart;
  const taken = new Set([
    ...[...nodes, ...lines].map(({ id }) => id),
    ...nodes.map((n) => n.parent),
    ...lines.flatMap(({ from, to }) => [from, to]),
    ...annotationIds(flowchart),
  ]);
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  return id;
}
