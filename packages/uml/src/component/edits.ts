// The changes of a component diagram as pure functions. Each returns a new diagram and leaves its
// input unchanged; when nothing changes, e.g. for an unknown id, it returns the diagram it got. An
// added element is the last of its list. None makes a diagram that the reader refuses, or a new
// error among the findings on parents and relations: a diagram that has such a mistake can still be
// edited and repaired.

import {
  annotationIds,
  type Direction,
  isNodeColor,
  type Point,
  type Spacing,
  roundPoint,
} from '@gravionlabs/cartouche-format';
import type {
  ComponentDiagram,
  ComponentElement,
  ComponentElementType,
  ComponentRelation,
} from './model';
import { fitsRelationEnd, mayLieIn } from './rules';

/** An element to add; its type is `component` if not said. */
export type NewComponentElement = Omit<ComponentElement, 'id' | 'type'> &
  Partial<Pick<ComponentElement, 'type'>>;
export type NewComponentRelation = Omit<ComponentRelation, 'id'>;

/**
 * Fields to set; a field set to `undefined` is removed, unless the element needs it. An element is
 * moved with `moveComponentElement` and put into another with `setComponentParent`.
 */
export type ComponentElementChanges = {
  readonly [K in Exclude<keyof ComponentElement, 'id' | 'position' | 'parent'>]?:
    | ComponentElement[K]
    | undefined;
};
export type ComponentRelationChanges = {
  readonly [K in Exclude<keyof ComponentRelation, 'id'>]?: ComponentRelation[K] | undefined;
};

/**
 * An element needs a name. A parent has to be an element that may hold one of this type; it loses
 * its position. A stereotype of another type than a component is left out.
 */
export function addComponentElement(
  diagram: ComponentDiagram,
  fields: NewComponentElement,
): ComponentDiagram {
  const type = fields.type ?? 'component';
  const { name, parent } = fields;
  if (!name || (parent && !canHold(diagram, parent, type))) return diagram;
  const id = newId(diagram, slug(name) || type);
  const added = changed<ComponentElement>(
    { id, type, name },
    { ...fields, type, ...(type === 'component' ? {} : { stereotype: undefined }) },
  );
  return withoutPositionsOfParents(
    { ...diagram, elements: [...diagram.elements, added] },
    parent || undefined,
  );
}

/**
 * A new name keeps the id; a change that would remove it keeps the name. A new type is refused when
 * the element could not lie where it lies or hold what it holds. It drops the stereotype of what is
 * no component, and the relations of the element that the new type cannot have.
 */
export function changeComponentElement(
  diagram: ComponentDiagram,
  id: string,
  changes: ComponentElementChanges,
): ComponentDiagram {
  const element = diagram.elements.find((e) => e.id === id);
  if (!element) return diagram;
  const type = changes.type || element.type;
  if (type !== element.type && !mayBecome(diagram, element, type)) return diagram;
  const next = changed(element, {
    ...changes,
    type,
    ...(type === 'component' ? {} : { stereotype: undefined }),
  });
  if (next === element) return diagram;
  const elements = diagram.elements.map((e) => (e === element ? next : e));
  if (type === element.type) return { ...diagram, elements };
  const relations = diagram.relations.filter((r) =>
    (['from', 'to'] as const).every(
      (end) =>
        r[end] !== id ||
        fitsRelationEnd(r.kind, end, type) ||
        !fitsRelationEnd(r.kind, end, element.type),
    ),
  );
  return {
    ...diagram,
    elements,
    relations: same(relations, diagram.relations) ? diagram.relations : relations,
  };
}

/**
 * Moves the element and those in it by the offset `by`. An element that others lie in has no
 * position of its own, so only theirs change. `places` says where elements without a position are
 * drawn; one that is neither there nor has a position stays with the automatic layout.
 */
export function moveComponentElement(
  diagram: ComponentDiagram,
  id: string,
  by: Point,
  places: ReadonlyMap<string, Point> = new Map(),
): ComponentDiagram {
  if (!isFinitePoint(by)) return diagram;
  const offset = roundPoint(by);
  if (offset.x === 0 && offset.y === 0) return diagram;
  const moved = withElementsInside(diagram, id);
  const parents = new Set(diagram.elements.map(({ parent }) => parent));
  const elements = diagram.elements.map((e) => {
    if (!moved.has(e.id) || parents.has(e.id)) return e;
    const from = e.position ?? places.get(e.id);
    if (!from) return e;
    return changed(e, { position: { x: within(from.x + offset.x), y: within(from.y + offset.y) } });
  });
  return same(elements, diagram.elements) ? diagram : { ...diagram, elements };
}

/**
 * Puts the element into another one, or with `undefined` out of the one it lies in. Its position
 * stays. The new parent has to be one that may hold it and is not the element or one in it.
 */
export function setComponentParent(
  diagram: ComponentDiagram,
  id: string,
  parent: string | undefined,
): ComponentDiagram {
  const element = diagram.elements.find((e) => e.id === id);
  if (!element || element.parent === (parent || undefined)) return diagram;
  if (
    parent &&
    (!canHold(diagram, parent, element.type) || withElementsInside(diagram, id).has(parent))
  ) {
    return diagram;
  }
  const elements = diagram.elements.map((e) => (e === element ? changed(e, { parent }) : e));
  return withoutPositionsOfParents({ ...diagram, elements }, parent || undefined);
}

/** The elements that `setComponentParent` accepts as the parent of the element, in their order. */
export function allowedComponentParents(
  diagram: ComponentDiagram,
  id: string,
): readonly ComponentElement[] {
  const element = diagram.elements.find((e) => e.id === id);
  if (!element) return [];
  const inside = withElementsInside(diagram, id);
  return diagram.elements.filter((e) => !inside.has(e.id) && mayLieIn(element.type, e.type));
}

/** Removes the element, those in it, and the relations of them all. */
export function removeComponentElement(diagram: ComponentDiagram, id: string): ComponentDiagram {
  if (!diagram.elements.some((e) => e.id === id)) return diagram;
  const removed = withElementsInside(diagram, id);
  return {
    ...diagram,
    elements: diagram.elements.filter((e) => !removed.has(e.id)),
    relations: diagram.relations.filter((r) => !removed.has(r.from) && !removed.has(r.to)),
  };
}

/** Both ends have to be elements of the diagram that the kind of the relation can connect. */
export function addComponentRelation(
  diagram: ComponentDiagram,
  fields: NewComponentRelation,
): ComponentDiagram {
  const { kind, from, to } = fields;
  const source = diagram.elements.find((e) => e.id === from);
  const target = diagram.elements.find((e) => e.id === to);
  if (!source || !target) return diagram;
  if (!fitsRelationEnd(kind, 'from', source.type) || !fitsRelationEnd(kind, 'to', target.type)) {
    return diagram;
  }
  if (kind === 'depends-on' && from === to) return diagram;
  const name = [source, target].map((e) => slug(e.name) || e.type).join('-');
  const added = changed<ComponentRelation>(
    { id: newId(diagram, name), kind, from, to },
    { ...fields },
  );
  return { ...diagram, relations: [...diagram.relations, added] };
}

/**
 * A new end has to exist and fit the kind, a new kind has to fit both ends, and no change lets an
 * element depend on itself. An end that was unknown may stay so, to repair one end after the other.
 */
export function changeComponentRelation(
  diagram: ComponentDiagram,
  id: string,
  changes: ComponentRelationChanges,
): ComponentDiagram {
  const relation = diagram.relations.find((r) => r.id === id);
  if (!relation) return diagram;
  const next = changed(relation, changes);
  if (next === relation) return diagram;
  const newKind = next.kind !== relation.kind;
  for (const end of ['from', 'to'] as const) {
    const newEnd = next[end] !== relation[end];
    if (!newKind && !newEnd) continue;
    const type = diagram.elements.find((e) => e.id === next[end])?.type;
    if (type ? !fitsRelationEnd(next.kind, end, type) : newEnd) return diagram;
  }
  const newConnection = newKind || next.from !== relation.from || next.to !== relation.to;
  if (newConnection && next.kind === 'depends-on' && next.from === next.to) return diagram;
  return { ...diagram, relations: diagram.relations.map((r) => (r === relation ? next : r)) };
}

/** Puts the relation to the place `to` of the list; a place outside the list changes nothing. */
export function moveComponentRelation(
  diagram: ComponentDiagram,
  id: string,
  to: number,
): ComponentDiagram {
  const from = diagram.relations.findIndex((r) => r.id === id);
  if (from < 0 || from === to || !Number.isInteger(to)) return diagram;
  if (to < 0 || to >= diagram.relations.length) return diagram;
  const relations = [...diagram.relations];
  relations.splice(to, 0, ...relations.splice(from, 1));
  return { ...diagram, relations };
}

export function removeComponentRelation(diagram: ComponentDiagram, id: string): ComponentDiagram {
  const relations = diagram.relations.filter((r) => r.id !== id);
  return relations.length === diagram.relations.length ? diagram : { ...diagram, relations };
}

/** Leaves the place of every element to the automatic layout. */
export function clearComponentPositions(diagram: ComponentDiagram): ComponentDiagram {
  const elements = diagram.elements.map((e) => changed(e, { position: undefined }));
  return same(elements, diagram.elements) ? diagram : { ...diagram, elements };
}

/** `undefined` unsets the direction. */
export function setComponentDirection(
  diagram: ComponentDiagram,
  direction: Direction | undefined,
): ComponentDiagram {
  return changed(diagram, { direction });
}

/** `undefined` unsets the spacing. */
export function setComponentSpacing(
  diagram: ComponentDiagram,
  spacing: Spacing | undefined,
): ComponentDiagram {
  return changed(diagram, { spacing });
}

/** Without these an element cannot be read again. */
const REQUIRED: readonly string[] = ['type', 'name', 'kind', 'from', 'to'];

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

const canHold = ({ elements }: ComponentDiagram, id: string, type: ComponentElementType): boolean =>
  elements.some((e) => e.id === id && mayLieIn(type, e.type));

/** Whether the element may lie where it lies and hold what it holds as one of this type. */
function mayBecome(
  { elements }: ComponentDiagram,
  element: ComponentElement,
  type: ComponentElementType,
): boolean {
  const parent = elements.find((e) => e.id === element.parent);
  return (
    (!parent || mayLieIn(type, parent.type)) &&
    elements.every((e) => e.parent !== element.id || mayLieIn(e.type, type))
  );
}

/** The id and those of all elements that lie in it, however deep; safe for a circle of parents. */
function withElementsInside({ elements }: ComponentDiagram, id: string): ReadonlySet<string> {
  const found = new Set([id]);
  // A set is iterated including what is added during the loop.
  for (const holder of found) {
    for (const e of elements) if (e.parent === holder) found.add(e.id);
  }
  return found;
}

/** An element that others lie in must have no position, so the new parent loses its own. */
function withoutPositionsOfParents(
  diagram: ComponentDiagram,
  parent: string | undefined,
): ComponentDiagram {
  const parents = new Set(diagram.elements.map((e) => e.parent));
  const elements = diagram.elements.map((e) =>
    e.id === parent || (e.position && parents.has(e.id)) ? changed(e, { position: undefined }) : e,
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
 * `base`, or `base-2`, `base-3` and so on: an id no element, relation, note or frame has. Ids that are only
 * referred to are taken too, so that a new element does not silently repair a dangling reference.
 */
function newId(diagram: ComponentDiagram, base: string): string {
  const { elements, relations } = diagram;
  const taken = new Set([
    ...annotationIds(diagram),
    ...[...elements, ...relations].map(({ id }) => id),
    ...elements.map((e) => e.parent),
    ...relations.flatMap(({ from, to }) => [from, to]),
  ]);
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  return id;
}
