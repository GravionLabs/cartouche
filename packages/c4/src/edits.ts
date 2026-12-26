// The changes of a C4 diagram as pure functions. Each returns a new diagram and leaves its input
// unchanged; when nothing changes, e.g. for an unknown id, it returns the diagram it got. An added
// element is the last of its list. None makes a diagram that the reader refuses, or a new error
// among the findings on parents and relations: a diagram that has such a mistake can still be edited
// and repaired. The same rules as in packages/uml/src/component/edits.ts, which this package may not
// import (ADR 0001).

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
} from '@gravionlabs/cartouche-format';
import type { C4Diagram, C4Element, C4Relation } from './model';
import { holdsElements, mayBeRelated } from './rules';

/** An element to add; its type is `system` if not said. */
export type NewC4Element = Omit<C4Element, 'id' | 'type' | 'shape'> & {
  readonly type?: C4Element['type'];
  /** `application` is the default and is not stored. */
  readonly shape?: C4Element['shape'] | 'application';
};
export type NewC4Relation = Omit<C4Relation, 'id'>;

/**
 * Fields to set; a field set to `undefined` is removed, unless the element needs it. An element is
 * moved with `moveC4Element` and put into another with `setC4Parent`.
 */
export type C4ElementChanges = {
  readonly [K in Exclude<keyof NewC4Element, 'position' | 'parent'>]?: NewC4Element[K] | undefined;
};
export type C4RelationChanges = {
  readonly [K in Exclude<keyof C4Relation, 'id'>]?: C4Relation[K] | undefined;
};

/** Where each element is drawn, by its id; the layout of a diagram. */
export type C4Layout = (diagram: C4Diagram) => ReadonlyMap<string, Rect>;

/**
 * An element needs a name. A parent has to be a boundary; it loses its position. A technology and a
 * shape of what is no container are left out.
 */
export function addC4Element(diagram: C4Diagram, fields: NewC4Element): C4Diagram {
  const type = fields.type ?? 'system';
  const { name, parent } = fields;
  if (!name || (parent && !isBoundary(diagram, parent))) return diagram;
  const id = newId(diagram, slug(name) || type);
  const added = changed<C4Element>(
    { id, type, name },
    { ...fields, type, ...onlyOfContainers(type) },
  );
  return withoutPositionsOfHolding({ ...diagram, elements: [...diagram.elements, added] });
}

/**
 * A new name keeps the id; a change that would remove it keeps the name. A boundary that holds
 * something keeps its type. A change away from a container drops technology and shape; a change to a
 * boundary drops the relations of the element.
 */
export function changeC4Element(
  diagram: C4Diagram,
  id: string,
  changes: C4ElementChanges,
): C4Diagram {
  const element = diagram.elements.find((e) => e.id === id);
  if (!element) return diagram;
  const type = changes.type || element.type;
  if (
    type !== element.type &&
    holdsElements(element.type) &&
    diagram.elements.some((e) => e.parent === id)
  ) {
    return diagram;
  }
  const next = changed(element, { ...changes, type, ...onlyOfContainers(type) });
  if (next === element) return diagram;
  const elements = diagram.elements.map((e) => (e === element ? next : e));
  if (type === element.type) return { ...diagram, elements };
  const relations =
    mayBeRelated(element.type) && !mayBeRelated(type)
      ? diagram.relations.filter((r) => r.from !== id && r.to !== id)
      : diagram.relations;
  return withoutPositionsOfHolding({
    ...diagram,
    elements,
    relations: same(relations, diagram.relations) ? diagram.relations : relations,
  });
}

/**
 * Moves the element and those in it by the offset `by`. A boundary that others lie in has no
 * position of its own, so only theirs change. `places` says where elements without a position are
 * drawn; one that is neither there nor has a position stays with the automatic layout.
 */
export function moveC4Element(
  diagram: C4Diagram,
  id: string,
  by: Point,
  places: ReadonlyMap<string, Point> = new Map(),
): C4Diagram {
  if (!isFinitePoint(by)) return diagram;
  const offset = roundPoint(by);
  if (offset.x === 0 && offset.y === 0) return diagram;
  const moved = withElementsInside(diagram, id);
  const holding = holdingBoundaries(diagram);
  const elements = diagram.elements.map((e) => {
    if (!moved.has(e.id) || holding.has(e.id)) return e;
    const from = e.position ?? places.get(e.id);
    if (!from) return e;
    return changed(e, { position: { x: within(from.x + offset.x), y: within(from.y + offset.y) } });
  });
  return same(elements, diagram.elements) ? diagram : { ...diagram, elements };
}

/**
 * Puts the elements into a boundary, or with `undefined` out of the one they lie in. Their positions
 * stay. One that lies in another of them stays in it. Nothing changes unless the parent is a
 * boundary that is none of them and lies in none of them.
 */
export function setC4Parent(
  diagram: C4Diagram,
  ids: string | readonly string[],
  parent: string | undefined,
): C4Diagram {
  const moved = outermost(diagram, ids);
  if (parent && !allowedC4Parents(diagram, ids).some(({ id }) => id === parent)) return diagram;
  const chosen = new Set(moved.map(({ id }) => id));
  const elements = diagram.elements.map((e) =>
    chosen.has(e.id) ? changed(e, { parent: parent || undefined }) : e,
  );
  if (same(elements, diagram.elements)) return diagram;
  return withoutPositionsOfHolding({ ...diagram, elements });
}

/** The boundaries that `setC4Parent` accepts as the parent of these elements, in their order. */
export function allowedC4Parents(
  diagram: C4Diagram,
  ids: string | readonly string[],
): readonly C4Element[] {
  const moved = outermost(diagram, ids);
  if (moved.length === 0) return [];
  const inside = new Set(moved.flatMap(({ id }) => [...withElementsInside(diagram, id)]));
  return diagram.elements.filter((e) => holdsElements(e.type) && !inside.has(e.id));
}

/**
 * Brings two or more elements to the left, right, top or bottom edge of the outermost of them, or to
 * the middle between these edges; see {@link arrange}.
 */
export function alignC4Elements(
  diagram: C4Diagram,
  ids: readonly string[],
  alignment: Alignment,
  layout: C4Layout,
): C4Diagram {
  return arrange(diagram, ids, 2, layout, (rects) => alignedPlaces(rects, alignment));
}

/** Spreads three or more elements between the outermost edges, with the same gap in between. */
export function distributeC4Elements(
  diagram: C4Diagram,
  ids: readonly string[],
  axis: Axis,
  layout: C4Layout,
): C4Diagram {
  return arrange(diagram, ids, 3, layout, (rects) => distributedPlaces(rects, axis));
}

/** Removes the element and its relations; what lies in it moves to its parent. */
export function removeC4Element(diagram: C4Diagram, id: string): C4Diagram {
  const removed = diagram.elements.find((e) => e.id === id);
  if (!removed) return diagram;
  // A parent that was the element itself, where it lay in itself, is gone with it.
  const outer = removed.parent === id ? undefined : removed.parent;
  const elements = diagram.elements
    .filter((e) => e !== removed)
    .map((e) =>
      // Not into itself, as where two lie in each other.
      e.parent === id ? changed(e, { parent: outer === e.id ? undefined : outer }) : e,
    );
  const relations = diagram.relations.filter((r) => r.from !== id && r.to !== id);
  return withoutPositionsOfHolding({
    ...diagram,
    elements,
    relations: same(relations, diagram.relations) ? diagram.relations : relations,
  });
}

/** Both ends have to be elements of the diagram and no boundaries. */
export function addC4Relation(diagram: C4Diagram, fields: NewC4Relation): C4Diagram {
  const { from, to } = fields;
  const source = diagram.elements.find((e) => e.id === from);
  const target = diagram.elements.find((e) => e.id === to);
  if (!source || !target || !mayBeRelated(source.type) || !mayBeRelated(target.type)) {
    return diagram;
  }
  const name = [source, target].map((e) => slug(e.name) || e.type).join('-');
  const added = changed<C4Relation>({ id: newId(diagram, name), from, to }, fields);
  return { ...diagram, relations: [...diagram.relations, added] };
}

/**
 * A new end has to exist and be no boundary. An end that was wrong may stay so, to repair one end
 * after the other.
 */
export function changeC4Relation(
  diagram: C4Diagram,
  id: string,
  changes: C4RelationChanges,
): C4Diagram {
  const relation = diagram.relations.find((r) => r.id === id);
  if (!relation) return diagram;
  const next = changed(relation, changes);
  if (next === relation) return diagram;
  for (const end of ['from', 'to'] as const) {
    if (next[end] === relation[end]) continue;
    const element = diagram.elements.find((e) => e.id === next[end]);
    if (!element || !mayBeRelated(element.type)) return diagram;
  }
  return { ...diagram, relations: diagram.relations.map((r) => (r === relation ? next : r)) };
}

/** Puts the relation to the place `to` of the list; a place outside the list changes nothing. */
export function moveC4Relation(diagram: C4Diagram, id: string, to: number): C4Diagram {
  const from = diagram.relations.findIndex((r) => r.id === id);
  if (from < 0 || from === to || !Number.isInteger(to)) return diagram;
  if (to < 0 || to >= diagram.relations.length) return diagram;
  const relations = [...diagram.relations];
  relations.splice(to, 0, ...relations.splice(from, 1));
  return { ...diagram, relations };
}

export function removeC4Relation(diagram: C4Diagram, id: string): C4Diagram {
  const relations = diagram.relations.filter((r) => r.id !== id);
  return relations.length === diagram.relations.length ? diagram : { ...diagram, relations };
}

/** Leaves the place of every element to the automatic layout. */
export function clearC4Positions(diagram: C4Diagram): C4Diagram {
  const elements = diagram.elements.map((e) => changed(e, { position: undefined }));
  return same(elements, diagram.elements) ? diagram : { ...diagram, elements };
}

/** `undefined` unsets the direction. */
export function setC4Direction(diagram: C4Diagram, direction: Direction | undefined): C4Diagram {
  return changed(diagram, { direction });
}

/** `undefined` unsets the spacing. */
export function setC4Spacing(diagram: C4Diagram, spacing: Spacing | undefined): C4Diagram {
  return changed(diagram, { spacing });
}

/**
 * Moves the elements among `ids` to where `place` puts them, if at least `least` of them lie in none
 * of the others and these all have the same parent; what lies in one goes with it. The automatic
 * layout would arrange the rest anew around what has a position, so a move also stores where every
 * other element is.
 */
function arrange(
  diagram: C4Diagram,
  ids: readonly string[],
  least: number,
  layout: C4Layout,
  place: (rects: readonly Rect[]) => readonly Point[],
): C4Diagram {
  const chosen = outermost(diagram, ids);
  const { parentOf } = nestingOf(diagram.elements);
  if (chosen.length < least || new Set(chosen.map(({ id }) => parentOf.get(id))).size > 1) {
    return diagram;
  }
  const drawn = layout(diagram);
  const rects = chosen.map(({ id }) => drawn.get(id)!);
  const offsets = new Map<string, Point>();
  place(rects).forEach((point, i) => {
    const to = roundPoint(point);
    const by = { x: to.x - rects[i]!.x, y: to.y - rects[i]!.y };
    if (by.x === 0 && by.y === 0) return;
    for (const id of withElementsInside(diagram, chosen[i]!.id)) offsets.set(id, by);
  });
  if (offsets.size === 0) return diagram;

  const holding = holdingBoundaries(diagram);
  const elements = diagram.elements.map((e) => {
    const by = offsets.get(e.id);
    if (holding.has(e.id) || (!by && e.position)) return e;
    const { x, y } = drawn.get(e.id)!;
    return changed(e, { position: { x: x + (by?.x ?? 0), y: y + (by?.y ?? 0) } });
  });
  return { ...diagram, elements };
}

/** The elements among `ids` that lie in no other of them, in the order of the diagram. */
function outermost({ elements }: C4Diagram, ids: string | readonly string[]): readonly C4Element[] {
  const chosen = new Set(typeof ids === 'string' ? [ids] : ids);
  const nesting = nestingOf(elements);
  return elements.filter(
    ({ id }) => chosen.has(id) && !ancestorsOf(nesting, id).some((a) => chosen.has(a)),
  );
}

/** Without these an element cannot be read again. */
const REQUIRED: readonly string[] = ['type', 'name', 'from', 'to'];

/**
 * The element with the changes, in the form the reader gives it (parse.ts): unset rather than empty,
 * `false` or the default shape, whole numbers. The element itself when that changes nothing.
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
      given === '' || given === false || (key === 'shape' && given === 'application')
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

/** Unsets what only a container has, on any other type. */
const onlyOfContainers = (type: C4Element['type']): object =>
  type === 'container' ? {} : { technology: undefined, shape: undefined };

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

const isBoundary = ({ elements }: C4Diagram, id: string): boolean =>
  elements.some((e) => e.id === id && holdsElements(e.type));

/** The id and those of all elements that lie in it, however deep; safe for a circle of parents. */
function withElementsInside({ elements }: C4Diagram, id: string): ReadonlySet<string> {
  const found = new Set([id]);
  // A set is iterated including what is added during the loop.
  for (const holder of found) {
    for (const e of elements) if (e.parent === holder) found.add(e.id);
  }
  return found;
}

/** The boundaries that others lie in: the reader refuses a position of one. */
function holdingBoundaries({ elements }: C4Diagram): ReadonlySet<string> {
  const parents = new Set(elements.map(({ parent }) => parent));
  return new Set(
    elements.filter((e) => holdsElements(e.type) && parents.has(e.id)).map(({ id }) => id),
  );
}

function withoutPositionsOfHolding(diagram: C4Diagram): C4Diagram {
  const holding = holdingBoundaries(diagram);
  const elements = diagram.elements.map((e) =>
    holding.has(e.id) ? changed(e, { position: undefined }) : e,
  );
  return { ...diagram, elements };
}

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
 * `base`, or `base-2`, `base-3` and so on: an id no element or relation has. Ids that are only
 * referred to are taken too, so that a new element does not silently repair a dangling reference.
 */
function newId({ elements, relations }: C4Diagram, base: string): string {
  const taken = new Set([
    ...[...elements, ...relations].map(({ id }) => id),
    ...elements.map((e) => e.parent),
    ...relations.flatMap(({ from, to }) => [from, to]),
  ]);
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  return id;
}
