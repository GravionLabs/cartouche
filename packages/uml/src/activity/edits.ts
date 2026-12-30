// The changes of an activity diagram as pure functions. Each returns a new diagram and leaves its
// input unchanged; when nothing changes, e.g. for an unknown id, it returns the diagram it got. An
// added element is the last of its list. None makes a diagram that the reader refuses: a value that
// it would refuse, such as a position that is no number, is not set.

import {
  annotationIds,
  type Direction,
  isNodeColor,
  type Point,
  type Spacing,
  roundPoint,
} from '@gravionlabs/cartouche-format';
import {
  type ActivityDiagram,
  type ActivityFlow,
  type ActivityLane,
  type ActivityNode,
  mayHaveName,
} from './model';

/** A node to add; its type is `action` if not said. */
export type NewActivityNode = Omit<ActivityNode, 'id' | 'type'> &
  Partial<Pick<ActivityNode, 'type'>>;
export type NewActivityFlow = Omit<ActivityFlow, 'id'>;

/**
 * Fields to set; a field set to `undefined` is removed, unless the element needs it. A node is moved
 * with `moveActivityNode`.
 */
export type ActivityNodeChanges = {
  readonly [K in Exclude<keyof ActivityNode, 'id' | 'position'>]?: ActivityNode[K] | undefined;
};
export type ActivityFlowChanges = {
  readonly [K in Exclude<keyof ActivityFlow, 'id'>]?: ActivityFlow[K] | undefined;
};

/**
 * An action needs a name. A name of a type that has none is left out, as is a lane the diagram does
 * not have.
 */
export function addActivityNode(
  diagram: ActivityDiagram,
  fields: NewActivityNode,
): ActivityDiagram {
  const type = fields.type ?? 'action';
  if (type === 'action' && !fields.name) return diagram;
  const name = mayHaveName(type) ? fields.name : undefined;
  const id = newId(diagram, slug(name ?? '') || type);
  const lane = hasLane(diagram, fields.lane) ? fields.lane : undefined;
  const added = changed<ActivityNode>({ id, type }, { ...fields, type, name, lane });
  return { ...diagram, nodes: [...diagram.nodes, added] };
}

/**
 * A new name keeps the id. A change that would leave an action without a name changes nothing. A new
 * type drops a name it cannot have, and the flows into an initial or out of a final node. A lane the
 * diagram does not have is not set.
 */
export function changeActivityNode(
  diagram: ActivityDiagram,
  id: string,
  changes: ActivityNodeChanges,
): ActivityDiagram {
  const node = diagram.nodes.find((n) => n.id === id);
  if (!node) return diagram;
  const { type = node.type, ...rest } = changes;
  // The name of an action stays when it is to be removed.
  if (type === 'action' && 'name' in rest && !rest.name) delete rest.name;
  if (rest.lane && !hasLane(diagram, rest.lane)) delete rest.lane;
  const next = changed(node, {
    ...rest,
    type,
    ...(mayHaveName(type) ? {} : { name: undefined }),
  });
  if (next === node || (next.type === 'action' && !next.name)) return diagram;
  const nodes = diagram.nodes.map((n) => (n === node ? next : n));
  if (next.type === node.type) return { ...diagram, nodes };
  const flows = diagram.flows.filter(
    (f) => !(next.type === 'initial' && f.to === id) && !(next.type === 'final' && f.from === id),
  );
  return { ...diagram, nodes, flows: same(flows, diagram.flows) ? diagram.flows : flows };
}

/**
 * Moves the node by the offset `by`. `places` says where nodes without a position are drawn; one
 * that is neither there nor has a position stays with the automatic layout.
 */
export function moveActivityNode(
  diagram: ActivityDiagram,
  id: string,
  by: Point,
  places: ReadonlyMap<string, Point> = new Map(),
): ActivityDiagram {
  if (!isFinitePoint(by)) return diagram;
  const offset = roundPoint(by);
  if (offset.x === 0 && offset.y === 0) return diagram;
  const node = diagram.nodes.find((n) => n.id === id);
  const from = node?.position ?? places.get(id);
  if (!node || !from) return diagram;
  const next = changed(node, {
    position: { x: within(from.x + offset.x), y: within(from.y + offset.y) },
  });
  if (next === node) return diagram;
  return { ...diagram, nodes: diagram.nodes.map((n) => (n === node ? next : n)) };
}

/** Removes the node and its flows. */
export function removeActivityNode(diagram: ActivityDiagram, id: string): ActivityDiagram {
  if (!diagram.nodes.some((n) => n.id === id)) return diagram;
  return {
    ...diagram,
    nodes: diagram.nodes.filter((n) => n.id !== id),
    flows: diagram.flows.filter((f) => f.from !== id && f.to !== id),
  };
}

/** Both ends have to be nodes of the diagram; none leads into an initial or out of a final one. */
export function addActivityFlow(
  diagram: ActivityDiagram,
  fields: NewActivityFlow,
): ActivityDiagram {
  const { from, to } = fields;
  const source = diagram.nodes.find((n) => n.id === from);
  const target = diagram.nodes.find((n) => n.id === to);
  if (!source || !target || source.type === 'final' || target.type === 'initial') return diagram;
  const name = [source, target].map((n) => slug(n.name ?? '') || n.type).join('-');
  const added = changed<ActivityFlow>({ id: newId(diagram, name), from, to }, fields);
  return { ...diagram, flows: [...diagram.flows, added] };
}

/** A new end has to be one that `addActivityFlow` accepts. */
export function changeActivityFlow(
  diagram: ActivityDiagram,
  id: string,
  changes: ActivityFlowChanges,
): ActivityDiagram {
  const flow = diagram.flows.find((f) => f.id === id);
  if (!flow) return diagram;
  const next = changed(flow, changes);
  if (next === flow) return diagram;
  const type = (end: string) => diagram.nodes.find((n) => n.id === end)?.type;
  if (next.from !== flow.from && (!type(next.from) || type(next.from) === 'final')) return diagram;
  if (next.to !== flow.to && (!type(next.to) || type(next.to) === 'initial')) return diagram;
  return { ...diagram, flows: diagram.flows.map((f) => (f === flow ? next : f)) };
}

/** Puts the flow to the place `to` of the list; a place outside the list changes nothing. */
export function moveActivityFlow(
  diagram: ActivityDiagram,
  id: string,
  to: number,
): ActivityDiagram {
  const flows = moved(diagram.flows, id, to);
  return flows ? { ...diagram, flows } : diagram;
}

export function removeActivityFlow(diagram: ActivityDiagram, id: string): ActivityDiagram {
  const flows = diagram.flows.filter((f) => f.id !== id);
  return flows.length === diagram.flows.length ? diagram : { ...diagram, flows };
}

/** Adds a lane as the last one; it needs a name. */
export function addActivityLane(diagram: ActivityDiagram, name: string): ActivityDiagram {
  if (!name) return diagram;
  const lane: ActivityLane = { id: newId(diagram, slug(name) || 'lane'), name };
  return { ...diagram, lanes: [...(diagram.lanes ?? []), lane] };
}

/** A new name keeps the id; an empty one changes nothing. */
export function renameActivityLane(
  diagram: ActivityDiagram,
  id: string,
  name: string,
): ActivityDiagram {
  const lane = diagram.lanes?.find((l) => l.id === id);
  if (!name || !lane || lane.name === name) return diagram;
  return { ...diagram, lanes: diagram.lanes!.map((l) => (l === lane ? { id, name } : l)) };
}

/** Puts the lane to the place `to` of the list; a place outside the list changes nothing. */
export function moveActivityLane(
  diagram: ActivityDiagram,
  id: string,
  to: number,
): ActivityDiagram {
  const lanes = diagram.lanes && moved(diagram.lanes, id, to);
  return lanes ? { ...diagram, lanes } : diagram;
}

/** Removes the lane; its nodes and their flows stay, in no lane. */
export function removeActivityLane(diagram: ActivityDiagram, id: string): ActivityDiagram {
  if (!hasLane(diagram, id)) return diagram;
  const { lanes = [], ...rest } = diagram;
  const left = lanes.filter((l) => l.id !== id);
  return {
    ...rest,
    ...(left.length > 0 ? { lanes: left } : {}),
    nodes: diagram.nodes.map((n) => (n.lane === id ? changed(n, { lane: undefined }) : n)),
  };
}

/** Leaves the place of every node to the automatic layout. */
export function clearActivityPositions(diagram: ActivityDiagram): ActivityDiagram {
  const nodes = diagram.nodes.map((n) => changed(n, { position: undefined }));
  return same(nodes, diagram.nodes) ? diagram : { ...diagram, nodes };
}

/** `undefined` unsets the direction. */
export function setActivityDirection(
  diagram: ActivityDiagram,
  direction: Direction | undefined,
): ActivityDiagram {
  return changed(diagram, { direction });
}

/** `undefined` unsets the spacing. */
export function setActivitySpacing(
  diagram: ActivityDiagram,
  spacing: Spacing | undefined,
): ActivityDiagram {
  return changed(diagram, { spacing });
}

const hasLane = ({ lanes }: ActivityDiagram, id: string | undefined): boolean =>
  lanes?.some((l) => l.id === id) ?? false;

/** The list with the element at the place `to`, or `undefined` when that changes nothing. */
function moved<T extends { readonly id: string }>(
  list: readonly T[],
  id: string,
  to: number,
): T[] | undefined {
  const from = list.findIndex((item) => item.id === id);
  if (from < 0 || from === to || !Number.isInteger(to)) return undefined;
  if (to < 0 || to >= list.length) return undefined;
  const result = [...list];
  result.splice(to, 0, ...result.splice(from, 1));
  return result;
}

/** Without these an element cannot be read again. */
const REQUIRED: readonly string[] = ['type', 'from', 'to'];

/**
 * The element with the changes, in the form the reader gives it (parse.ts): unset rather than empty,
 * whole numbers. The element itself when that changes nothing.
 */
function changed<T extends object>(element: T, changes: object): T {
  const result: Record<string, unknown> = { ...(element as Record<string, unknown>) };
  let differs = false;
  for (const [key, given] of Object.entries(changes)) {
    if (key === 'id') continue;
    if (REQUIRED.includes(key) && !given) continue;
    if (key === 'color' && given && !isNodeColor(given)) continue;
    if (key === 'position' && given && !isFinitePoint(given as Point)) continue;
    const value =
      given === '' ? undefined : key === 'position' && given ? roundPoint(given as Point) : given;
    if (equal(result[key], value)) continue;
    differs = true;
    if (value === undefined) delete result[key];
    else result[key] = value;
  }
  return differs ? (result as T) : element;
}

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

/** A name as part of an id: lower case, letters and digits of any script, words joined by `-`. */
const slug = (name: string): string =>
  name
    .normalize('NFKD')
    // The accents that NFKD splits off Latin, Greek and Cyrillic letters.
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');

/**
 * `base`, or `base-2`, `base-3` and so on: an id no lane, node or flow has. Ids that are only
 * referred to are taken too, so that a new element does not silently repair a dangling reference.
 */
function newId(diagram: ActivityDiagram, base: string): string {
  const { lanes = [], nodes, flows } = diagram;
  const taken = new Set([
    ...[...lanes, ...nodes, ...flows].map(({ id }) => id),
    ...nodes.flatMap(({ lane }) => lane ?? []),
    ...flows.flatMap(({ from, to }) => [from, to]),
    ...annotationIds(diagram),
  ]);
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  return id;
}
