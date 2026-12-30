// The changes of an entity-relationship diagram as pure functions. Each returns a new diagram and
// leaves its input unchanged; when nothing changes, e.g. for an unknown id, it returns the diagram it
// got. An added element is the last of its list. The same rules as in packages/uml/src/class/edits.ts,
// which this package may not import (ADR 0001).

import {
  annotationIds,
  alignedPlaces,
  bendsAfterMove,
  type Alignment,
  type Axis,
  type Direction,
  distributedPlaces,
  type Point,
  type Rect,
  type Spacing,
  roundPoint,
} from '@gravionlabs/cartouche-format';
import { layoutErDiagram } from './layout';
import type { Attribute, Entity, ErDiagram, Relationship } from './model';

/** Fields to set; a field set to `undefined` is removed, unless the element needs it. */
export type Changes<T> = { readonly [K in Exclude<keyof T, 'id'>]?: T[K] | undefined };

export type NewEntity = Omit<Entity, 'id' | 'attributes'> & Partial<Pick<Entity, 'attributes'>>;
export type NewRelationship = Omit<Relationship, 'id'>;

export function addEntity(diagram: ErDiagram, fields: NewEntity): ErDiagram {
  if (!fields.name) return diagram;
  const id = newId(diagram, slug(fields.name) || 'entity');
  const added = changed<Entity>({ id, name: fields.name, attributes: [] }, fields);
  return { ...diagram, entities: [...diagram.entities, added] };
}

/** A new name keeps the id. */
export function changeEntity(diagram: ErDiagram, id: string, changes: Changes<Entity>): ErDiagram {
  return update(diagram, 'entities', id, (e) => changed(e, changes));
}

export function moveEntity(diagram: ErDiagram, id: string, position: Point): ErDiagram {
  return changeEntity(diagram, id, { position });
}

/**
 * Brings two or more entities to the left, right, top or bottom edge of the outermost of them, or to
 * the middle between these edges. Ids of other elements are ignored.
 */
export function alignEntities(
  diagram: ErDiagram,
  ids: readonly string[],
  alignment: Alignment,
): ErDiagram {
  return arrange(diagram, ids, 2, (rects) => alignedPlaces(rects, alignment));
}

/** Spreads three or more entities between the outermost edges, with the same gap in between. */
export function distributeEntities(
  diagram: ErDiagram,
  ids: readonly string[],
  axis: Axis,
): ErDiagram {
  return arrange(diagram, ids, 3, (rects) => distributedPlaces(rects, axis));
}

/** Removes the entity and its relationships. */
export function removeEntity(diagram: ErDiagram, id: string): ErDiagram {
  const entities = diagram.entities.filter((e) => e.id !== id);
  if (entities.length === diagram.entities.length) return diagram;
  const relationships = diagram.relationships.filter((r) => r.from !== id && r.to !== id);
  return { ...diagram, entities, relationships };
}

export function addAttribute(
  diagram: ErDiagram,
  entityId: string,
  attribute: Attribute,
): ErDiagram {
  if (!attribute.name) return diagram;
  return attributes(diagram, entityId, (list) => [...list, normalizedAttribute(attribute)]);
}

export function changeAttribute(
  diagram: ErDiagram,
  entityId: string,
  index: number,
  changes: Changes<Attribute>,
): ErDiagram {
  return attributes(diagram, entityId, (list) =>
    list.map((item, i) => (i === index ? changed(item, changes) : item)),
  );
}

/** Puts the attribute at `index` to the place `to` among those of its entity. */
export function moveAttribute(
  diagram: ErDiagram,
  entityId: string,
  index: number,
  to: number,
): ErDiagram {
  return attributes(diagram, entityId, (list) => reordered(list, index, to));
}

export function removeAttribute(diagram: ErDiagram, entityId: string, index: number): ErDiagram {
  return attributes(diagram, entityId, (list) => list.filter((_, i) => i !== index));
}

/** Both ends have to be entities of the diagram. */
export function addRelationship(diagram: ErDiagram, fields: NewRelationship): ErDiagram {
  const { from, to, cardinality } = fields;
  const source = diagram.entities.find((e) => e.id === from);
  const target = diagram.entities.find((e) => e.id === to);
  if (!source || !target) return diagram;
  const name = [source.name, target.name].map(slug).filter(Boolean).join('-');
  const id = newId(diagram, name || 'relationship');
  const added = changed<Relationship>({ id, from, to, cardinality }, fields);
  return { ...diagram, relationships: [...diagram.relationships, added] };
}

/** A new end has to be an entity of the diagram. Another end removes the bends. */
export function changeRelationship(
  diagram: ErDiagram,
  id: string,
  changes: Changes<Relationship>,
): ErDiagram {
  const unknown = [changes.from, changes.to].some(
    (end) => end && !diagram.entities.some((e) => e.id === end),
  );
  if (unknown) return diagram;
  return update(diagram, 'relationships', id, (r) => {
    // They were placed for the old route.
    const relinked =
      (changes.from && changes.from !== r.from) || (changes.to && changes.to !== r.to);
    return changed(r, relinked ? { bends: undefined, ...changes } : changes);
  });
}

/**
 * `after`, which is `before` with entities moved, with the bends that move along: those of a
 * relationship whose two ends are drawn elsewhere by the same offset. One call covers all that one
 * change moved.
 */
export function moveBendsAlong(before: ErDiagram, after: ErDiagram): ErDiagram {
  if (after === before || !before.relationships.some((r) => r.bends)) return after;
  const was = layoutErDiagram(before).elements;
  const now = layoutErDiagram(after).elements;
  const offset = (id: string): Point | undefined => {
    const [a, b] = [was.get(id), now.get(id)];
    return a && b && { x: b.x - a.x, y: b.y - a.y };
  };
  const old = new Map(before.relationships.map((r) => [r.id, r]));
  const relationships = after.relationships.map((r) => {
    const source = old.get(r.id);
    if (!source?.bends || source.from !== r.from || source.to !== r.to) return r;
    const [from, to] = [offset(r.from), offset(r.to)];
    if (!from || !to) return r;
    return changed(r, { bends: bendsAfterMove(source.bends, from, to) });
  });
  return same(relationships, after.relationships) ? after : { ...after, relationships };
}

/** Puts the relationship to the place `to` of the list. */
export function moveRelationship(diagram: ErDiagram, id: string, to: number): ErDiagram {
  const index = diagram.relationships.findIndex((r) => r.id === id);
  const relationships = reordered(diagram.relationships, index, to);
  return relationships === diagram.relationships ? diagram : { ...diagram, relationships };
}

export function removeRelationship(diagram: ErDiagram, id: string): ErDiagram {
  const relationships = diagram.relationships.filter((r) => r.id !== id);
  return relationships.length === diagram.relationships.length
    ? diagram
    : { ...diagram, relationships };
}

/** Leaves everything to the automatic layout: the places of entities and the bends of relationships. */
export function clearPositions(diagram: ErDiagram): ErDiagram {
  const entities = diagram.entities.map((e) => changed(e, { position: undefined }));
  const relationships = diagram.relationships.map((r) => changed(r, { bends: undefined }));
  return same(entities, diagram.entities) && same(relationships, diagram.relationships)
    ? diagram
    : { ...diagram, entities, relationships };
}

/** `undefined` unsets the direction. */
export function setDirection(diagram: ErDiagram, direction: Direction | undefined): ErDiagram {
  return changed(diagram, { direction });
}

/** `undefined` unsets the spacing. */
export function setSpacing(diagram: ErDiagram, spacing: Spacing | undefined): ErDiagram {
  return changed(diagram, { spacing });
}

/**
 * Moves the entities among `ids`, if there are at least `least`, to where `place` puts them. The
 * automatic layout would arrange the rest anew around what has a position, so a move also stores
 * where every other entity is.
 */
function arrange(
  diagram: ErDiagram,
  ids: readonly string[],
  least: number,
  place: (rects: readonly Rect[]) => readonly Point[],
): ErDiagram {
  const selected = diagram.entities.filter((e) => ids.includes(e.id));
  if (selected.length < least) return diagram;
  const { elements } = layoutErDiagram(diagram);
  const rects = selected.map((e) => elements.get(e.id)!);
  const targets = new Map(
    place(rects).map((point, i) => [selected[i]!.id, roundPoint(point)] as const),
  );
  const still = selected.every((e, i) => {
    const { x, y } = targets.get(e.id)!;
    return x === rects[i]!.x && y === rects[i]!.y;
  });
  if (still) return diagram;
  const moved = diagram.entities.reduce((next, e) => {
    if (e.position && !targets.has(e.id)) return next;
    const { x, y } = targets.get(e.id) ?? elements.get(e.id)!;
    return moveEntity(next, e.id, { x, y });
  }, diagram);
  return moveBendsAlong(diagram, moved);
}

/** Without these an element cannot be read again. */
const REQUIRED: readonly string[] = ['name', 'from', 'to', 'cardinality', 'attributes'];

/**
 * The element with the changes, in the form the reader gives it (parse.ts): unset rather than empty
 * or `false`, whole numbers. The element itself when that changes nothing.
 */
function changed<T extends object>(element: T, changes: object): T {
  const result: Record<string, unknown> = { ...(element as Record<string, unknown>) };
  let differs = false;
  for (const [key, given] of Object.entries(changes)) {
    if (key === 'id') continue;
    if (REQUIRED.includes(key) && !given) continue;
    const value = normalized(key, given);
    if (equal(result[key], value)) continue;
    differs = true;
    if (value === undefined) delete result[key];
    else result[key] = value;
  }
  return differs ? (result as T) : element;
}

function normalized(key: string, value: unknown): unknown {
  // The type of an attribute is a text of every attribute; empty means not said.
  if (key === 'type') return value ?? '';
  if (value === undefined || value === '' || value === false) return undefined;
  if (key === 'position') return roundPoint(value as Point);
  if (key === 'bends') {
    const bends = (value as readonly Point[]).map(roundPoint);
    return bends.length > 0 ? bends : undefined;
  }
  if (key === 'attributes') {
    return (value as readonly Attribute[]).filter((a) => a.name).map(normalizedAttribute);
  }
  return value;
}

const normalizedAttribute = (attribute: Attribute): Attribute =>
  changed<Attribute>({ name: attribute.name, type: '' }, attribute);

/** The same content, for the plain values of a model. */
function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) =>
      equal((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
    )
  );
}

/** Whether two lists hold the same elements, by identity. */
const same = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a.length === b.length && a.every((item, i) => item === b[i]);

/** The list with the item at `from` moved to `to`; the list itself when that is no move. */
function reordered<T>(list: readonly T[], from: number, to: number): readonly T[] {
  const isPlace = (i: number) => Number.isInteger(i) && i >= 0 && i < list.length;
  if (from === to || !isPlace(from) || !isPlace(to)) return list;
  const result = [...list];
  result.splice(to, 0, ...result.splice(from, 1));
  return result;
}

function update<K extends 'entities' | 'relationships'>(
  diagram: ErDiagram,
  list: K,
  id: string,
  change: (element: ErDiagram[K][number]) => ErDiagram[K][number],
): ErDiagram {
  const before: readonly ErDiagram[K][number][] = diagram[list];
  const after = before.map((element) => (element.id === id ? change(element) : element));
  return same(before, after) ? diagram : { ...diagram, [list]: after };
}

function attributes(
  diagram: ErDiagram,
  entityId: string,
  change: (list: readonly Attribute[]) => readonly Attribute[],
): ErDiagram {
  return update(diagram, 'entities', entityId, (e) => {
    const after = change(e.attributes);
    return same(e.attributes, after) ? e : { ...e, attributes: after };
  });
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
 * `base`, or `base-2`, `base-3` and so on: an id no entity or relationship has. Ids that are only
 * referred to are taken too, so that a new element does not silently repair a dangling reference.
 */
function newId(diagram: ErDiagram, base: string): string {
  const { entities, relationships } = diagram;
  const taken = new Set([
    ...[...entities, ...relationships].map(({ id }) => id),
    ...relationships.flatMap(({ from, to }) => [from, to]),
    ...annotationIds(diagram),
  ]);
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  return id;
}
