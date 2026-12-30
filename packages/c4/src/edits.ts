// The changes of a C4 diagram as pure functions. Each returns a new diagram and leaves its input
// unchanged; when nothing changes, e.g. for an unknown id, it returns the diagram it got. An added
// element is the last of its list. None makes a diagram that the reader refuses, or a new error
// among the findings on parents and relations: a diagram that has such a mistake can still be edited
// and repaired. The same rules as in packages/uml/src/component/edits.ts, which this package may not
// import (ADR 0001).

import {
  alignedPlaces,
  type Alignment,
  type Axis,
  type Direction,
  distributedPlaces,
  type Point,
  type Rect,
  type Spacing,
  annotationIds,
} from '@gravionlabs/cartouche-format';
import {
  allowedNestedParents,
  arrangedNested,
  changed as changedFields,
  type FieldRules,
  freeId,
  movedNested,
  sameItems,
  slug,
  withoutElement,
  withoutPositionsOfHolding as withoutPositions,
  withParent,
} from '@gravionlabs/cartouche-format/nested-edits';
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
    relations: sameItems(relations, diagram.relations) ? diagram.relations : relations,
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
  return withElements(diagram, movedNested(diagram.elements, holds, id, by, places));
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
  return withElements(diagram, withParent(diagram.elements, holds, ids, parent));
}

/** The boundaries that `setC4Parent` accepts as the parent of these elements, in their order. */
export function allowedC4Parents(
  diagram: C4Diagram,
  ids: string | readonly string[],
): readonly C4Element[] {
  return allowedNestedParents(diagram.elements, holds, ids);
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
  const elements = withoutElement(diagram.elements, holds, id);
  if (elements === diagram.elements) return diagram;
  const relations = diagram.relations.filter((r) => r.from !== id && r.to !== id);
  return {
    ...diagram,
    elements,
    relations: sameItems(relations, diagram.relations) ? diagram.relations : relations,
  };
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
  return sameItems(elements, diagram.elements) ? diagram : { ...diagram, elements };
}

/** `undefined` unsets the direction. */
export function setC4Direction(diagram: C4Diagram, direction: Direction | undefined): C4Diagram {
  return changed(diagram, { direction });
}

/** `undefined` unsets the spacing. */
export function setC4Spacing(diagram: C4Diagram, spacing: Spacing | undefined): C4Diagram {
  return changed(diagram, { spacing });
}

function arrange(
  diagram: C4Diagram,
  ids: readonly string[],
  least: number,
  layout: C4Layout,
  place: (rects: readonly Rect[]) => readonly Point[],
): C4Diagram {
  const draw = () => layout(diagram);
  return withElements(diagram, arrangedNested(diagram.elements, holds, ids, least, draw, place));
}

const withElements = (diagram: C4Diagram, elements: readonly C4Element[]): C4Diagram =>
  elements === diagram.elements ? diagram : { ...diagram, elements };

const holds = (element: C4Element): boolean => holdsElements(element.type);

const RULES: FieldRules = {
  required: ['type', 'name', 'from', 'to'],
  defaults: { shape: 'application' },
};

const changed = <T extends object>(element: T, changes: object): T =>
  changedFields(element, changes, RULES);

/** Unsets what only a container has, on any other type. */
const onlyOfContainers = (type: C4Element['type']): object =>
  type === 'container' ? {} : { technology: undefined, shape: undefined };

const isBoundary = ({ elements }: C4Diagram, id: string): boolean =>
  elements.some((e) => e.id === id && holdsElements(e.type));

const withoutPositionsOfHolding = (diagram: C4Diagram): C4Diagram =>
  withElements(diagram, withoutPositions(diagram.elements, holds));

/**
 * An id no element or relation has. Ids that are only referred to are taken too, so that a new
 * element does not silently repair a dangling reference.
 */
function newId(diagram: C4Diagram, base: string): string {
  const { elements, relations } = diagram;
  return freeId(
    base,
    new Set([
      ...[...elements, ...relations].map(({ id }) => id),
      ...elements.map((e) => e.parent),
      ...relations.flatMap(({ from, to }) => [from, to]),
      ...annotationIds(diagram),
    ]),
  );
}
