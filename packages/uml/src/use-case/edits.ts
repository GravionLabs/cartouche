// The changes of a use case diagram as pure functions. Each returns a new diagram and leaves its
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
  UseCaseDiagram,
  UseCaseElement,
  UseCaseElementType,
  UseCaseRelation,
  UseCaseRelationKind,
} from './model';
import { fitsEnd, fitsPair, isAcyclic, mayLieIn, successors, wayBetween } from './rules';
import { parentsOfUseCases } from './systems';

/** An element to add; its type is `use-case` if not said. */
export type NewUseCaseElement = Omit<UseCaseElement, 'id' | 'type'> &
  Partial<Pick<UseCaseElement, 'type'>>;
export type NewUseCaseRelation = Omit<UseCaseRelation, 'id'>;

/**
 * Fields to set; a field set to `undefined` is removed, unless the element needs it. An element is
 * moved with `moveUseCaseElement` and put into a system with `setUseCaseParent`.
 */
export type UseCaseElementChanges = {
  readonly [K in Exclude<keyof UseCaseElement, 'id' | 'position' | 'parent'>]?:
    | UseCaseElement[K]
    | undefined;
};
export type UseCaseRelationChanges = {
  readonly [K in Exclude<keyof UseCaseRelation, 'id'>]?: UseCaseRelation[K] | undefined;
};

/**
 * An element needs a name. Only a use case can be given a parent, which has to be a system; that
 * loses its position. A stereotype of another type than an actor is left out.
 */
export function addUseCaseElement(
  diagram: UseCaseDiagram,
  fields: NewUseCaseElement,
): UseCaseDiagram {
  const type = fields.type ?? 'use-case';
  const { name, parent } = fields;
  if (!name || (parent && !canHold(diagram, parent, type))) return diagram;
  const id = newId(diagram, slug(name) || type);
  const added = changed<UseCaseElement>(
    { id, type, name },
    { ...fields, type, ...(type === 'actor' ? {} : { stereotype: undefined }) },
  );
  return withoutPositionsOfParents({ ...diagram, elements: [...diagram.elements, added] });
}

/**
 * A new name keeps the id; a change that would remove it keeps the name. A new type is refused for a
 * use case that lies in a system and for a system that use cases lie in. It drops the stereotype of
 * what is no actor, and the relations of the element that were right before and are not any more.
 */
export function changeUseCaseElement(
  diagram: UseCaseDiagram,
  id: string,
  changes: UseCaseElementChanges,
): UseCaseDiagram {
  const element = diagram.elements.find((e) => e.id === id);
  if (!element) return diagram;
  const type = changes.type || element.type;
  if (type !== element.type && !mayBecome(diagram, element, type)) return diagram;
  const next = changed(element, {
    ...changes,
    type,
    ...(type === 'actor' ? {} : { stereotype: undefined }),
  });
  if (next === element) return diagram;
  const elements = diagram.elements.map((e) => (e === element ? next : e));
  if (type === element.type) return { ...diagram, elements };
  const types = new Map(diagram.elements.map((e) => [e.id, e.type]));
  const relations = diagram.relations.filter((r) => {
    if (r.from !== id && r.to !== id) return true;
    const from = types.get(r.from);
    const to = types.get(r.to);
    const fits = (own: UseCaseElementType) => {
      const source = r.from === id ? own : from;
      const target = r.to === id ? own : to;
      // With an unknown element at the other end only this one can be judged.
      return source && target ? fitsPair(r.kind, source, target) : fitsEnd(r.kind, own);
    };
    return fits(type) || !fits(element.type);
  });
  return withoutPositionsOfParents({
    ...diagram,
    elements,
    relations: same(relations, diagram.relations) ? diagram.relations : relations,
  });
}

/**
 * Moves the element by the offset `by`, a system with the use cases in it. A system that use cases
 * lie in has no position of its own, so only theirs change. `places` says where elements without a
 * position are drawn; one that is neither there nor has a position stays with the automatic layout.
 */
export function moveUseCaseElement(
  diagram: UseCaseDiagram,
  id: string,
  by: Point,
  places: ReadonlyMap<string, Point> = new Map(),
): UseCaseDiagram {
  if (!isFinitePoint(by)) return diagram;
  const offset = roundPoint(by);
  if (offset.x === 0 && offset.y === 0) return diagram;
  const moved = withUseCasesInside(diagram, id);
  const holding = parentsOfUseCases(diagram.elements);
  const elements = diagram.elements.map((e) => {
    if (!moved.has(e.id) || (e.type === 'system' && holding.has(e.id))) return e;
    const from = e.position ?? places.get(e.id);
    if (!from) return e;
    return changed(e, { position: { x: within(from.x + offset.x), y: within(from.y + offset.y) } });
  });
  return same(elements, diagram.elements) ? diagram : { ...diagram, elements };
}

/**
 * Puts the use case into a system, which loses its position, or with `undefined` takes the element
 * out of the one it lies in. The position of the element stays.
 */
export function setUseCaseParent(
  diagram: UseCaseDiagram,
  id: string,
  parent: string | undefined,
): UseCaseDiagram {
  const element = diagram.elements.find((e) => e.id === id);
  if (!element || element.parent === (parent || undefined)) return diagram;
  if (parent && !canHold(diagram, parent, element.type)) return diagram;
  const elements = diagram.elements.map((e) => (e === element ? changed(e, { parent }) : e));
  return withoutPositionsOfParents({ ...diagram, elements });
}

/** The elements that `setUseCaseParent` accepts as the parent of the element, in their order. */
export function allowedUseCaseParents(
  diagram: UseCaseDiagram,
  id: string,
): readonly UseCaseElement[] {
  const element = diagram.elements.find((e) => e.id === id);
  return element ? diagram.elements.filter((e) => mayLieIn(element.type, e.type)) : [];
}

/** Removes the element, of a system also the use cases in it, and the relations of them all. */
export function removeUseCaseElement(diagram: UseCaseDiagram, id: string): UseCaseDiagram {
  if (!diagram.elements.some((e) => e.id === id)) return diagram;
  const removed = withUseCasesInside(diagram, id);
  return {
    ...diagram,
    elements: diagram.elements.filter((e) => !removed.has(e.id)),
    relations: diagram.relations.filter((r) => !removed.has(r.from) && !removed.has(r.to)),
  };
}

/**
 * Both ends have to be two elements of the diagram that the kind of the relation can connect, and no
 * `include` or `generalization` closes a circle.
 */
export function addUseCaseRelation(
  diagram: UseCaseDiagram,
  fields: NewUseCaseRelation,
): UseCaseDiagram {
  const { kind, from, to } = fields;
  const source = diagram.elements.find((e) => e.id === from);
  const target = diagram.elements.find((e) => e.id === to);
  if (!source || !target || from === to) return diagram;
  if (!fitsPair(kind, source.type, target.type)) return diagram;
  if (closesCircle(diagram.relations, kind, from, to)) return diagram;
  const name = [source, target].map((e) => slug(e.name) || e.type).join('-');
  const added = changed<UseCaseRelation>(
    { id: newId(diagram, name), kind, from, to },
    { ...fields },
  );
  return { ...diagram, relations: [...diagram.relations, added] };
}

/**
 * A new end has to exist, and a new kind or end has to make a relation that `addUseCaseRelation`
 * would accept. An end that was unknown may stay so, to repair one end after the other.
 */
export function changeUseCaseRelation(
  diagram: UseCaseDiagram,
  id: string,
  changes: UseCaseRelationChanges,
): UseCaseDiagram {
  const relation = diagram.relations.find((r) => r.id === id);
  if (!relation) return diagram;
  const next = changed(relation, changes);
  if (next === relation) return diagram;
  const newKind = next.kind !== relation.kind;
  if (newKind || next.from !== relation.from || next.to !== relation.to) {
    const types = (['from', 'to'] as const).map((end) => {
      const type = diagram.elements.find((e) => e.id === next[end])?.type;
      const newEnd = next[end] !== relation[end];
      // An end that stays as it was is not judged, so that the other one can be repaired.
      const refused = type ? (newKind || newEnd) && !fitsEnd(next.kind, type) : newEnd;
      return { type, refused };
    });
    if (next.from === next.to || types.some(({ refused }) => refused)) return diagram;
    const [from, to] = types.map(({ type }) => type);
    const judged = from && to && fitsEnd(next.kind, from) && fitsEnd(next.kind, to);
    if (judged && !fitsPair(next.kind, from, to)) return diagram;
    const others = diagram.relations.filter((r) => r !== relation);
    if (closesCircle(others, next.kind, next.from, next.to)) return diagram;
  }
  return { ...diagram, relations: diagram.relations.map((r) => (r === relation ? next : r)) };
}

/** Puts the relation to the place `to` of the list; a place outside the list changes nothing. */
export function moveUseCaseRelation(
  diagram: UseCaseDiagram,
  id: string,
  to: number,
): UseCaseDiagram {
  const from = diagram.relations.findIndex((r) => r.id === id);
  if (from < 0 || from === to || !Number.isInteger(to)) return diagram;
  if (to < 0 || to >= diagram.relations.length) return diagram;
  const relations = [...diagram.relations];
  relations.splice(to, 0, ...relations.splice(from, 1));
  return { ...diagram, relations };
}

export function removeUseCaseRelation(diagram: UseCaseDiagram, id: string): UseCaseDiagram {
  const relations = diagram.relations.filter((r) => r.id !== id);
  return relations.length === diagram.relations.length ? diagram : { ...diagram, relations };
}

/** Leaves the place of every element to the automatic layout. */
export function clearUseCasePositions(diagram: UseCaseDiagram): UseCaseDiagram {
  const elements = diagram.elements.map((e) => changed(e, { position: undefined }));
  return same(elements, diagram.elements) ? diagram : { ...diagram, elements };
}

/** `undefined` unsets the direction. */
export function setUseCaseDirection(
  diagram: UseCaseDiagram,
  direction: Direction | undefined,
): UseCaseDiagram {
  return changed(diagram, { direction });
}

/** `undefined` unsets the spacing. */
export function setUseCaseSpacing(
  diagram: UseCaseDiagram,
  spacing: Spacing | undefined,
): UseCaseDiagram {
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

const canHold = ({ elements }: UseCaseDiagram, id: string, type: UseCaseElementType): boolean =>
  elements.some((e) => e.id === id && mayLieIn(type, e.type));

/** Whether the element may stay where it lies and keep what lies in it as one of this type. */
function mayBecome(
  { elements }: UseCaseDiagram,
  element: UseCaseElement,
  type: UseCaseElementType,
): boolean {
  const parent = elements.find((e) => e.id === element.parent);
  const leavesParent =
    parent && mayLieIn(element.type, parent.type) && !mayLieIn(type, parent.type);
  const leavesChildren = elements.some(
    (e) => e.parent === element.id && mayLieIn(e.type, element.type) && !mayLieIn(e.type, type),
  );
  return !leavesParent && !leavesChildren;
}

/** The id, and for a system those of the use cases in it. */
function withUseCasesInside({ elements }: UseCaseDiagram, id: string): ReadonlySet<string> {
  const system = elements.some((e) => e.id === id && e.type === 'system');
  const inside = elements.filter((e) => system && e.type === 'use-case' && e.parent === id);
  return new Set([id, ...inside.map((e) => e.id)]);
}

/** A system that use cases lie in must have no position. */
function withoutPositionsOfParents(diagram: UseCaseDiagram): UseCaseDiagram {
  const holding = parentsOfUseCases(diagram.elements);
  const elements = diagram.elements.map((e) =>
    e.type === 'system' && holding.has(e.id) ? changed(e, { position: undefined }) : e,
  );
  return { ...diagram, elements };
}

/** Whether a relation from `from` to `to` would close a circle that its kind may not have. */
const closesCircle = (
  relations: readonly UseCaseRelation[],
  kind: UseCaseRelationKind,
  from: string,
  to: string,
): boolean => isAcyclic(kind) && wayBetween(successors(relations, kind), to, from) !== undefined;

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
function newId(diagram: UseCaseDiagram, base: string): string {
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
