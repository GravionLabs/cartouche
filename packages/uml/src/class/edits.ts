// The changes of a class diagram as pure functions. Each returns a new diagram and leaves its input
// unchanged; when nothing changes, e.g. for an unknown id, it returns the diagram it got. An added
// element is the last of its list.

import {
  alignedPlaces,
  annotationIds,
  bendInserted,
  bendMoved,
  bendRemoved,
  bendsAfterMove,
  type Alignment,
  type Axis,
  distributedPlaces,
  nestingOf,
  type Point,
  type Rect,
  roundPoint,
} from '@gravionlabs/cartouche-format';
import { layoutClassDiagram, PACKAGE_HEAD, PACKAGE_PADDING } from './layout';
import type { Attribute, Class, ClassDiagram, Method, Package, Relation } from './model';

/** Fields to set; a field set to `undefined` is removed, unless the element needs it. */
export type Changes<T> = { readonly [K in Exclude<keyof T, 'id'>]?: T[K] | undefined };

export type NewPackage = Omit<Package, 'id'>;
export type NewClass = Omit<Class, 'id' | 'attributes' | 'methods'> &
  Partial<Pick<Class, 'attributes' | 'methods'>>;
export type NewRelation = Omit<Relation, 'id'>;

/** A parent has to be a package of the diagram. */
export function addPackage(diagram: ClassDiagram, fields: NewPackage): ClassDiagram {
  if (!fields.name || !knowsPackage(diagram, fields.parent)) return diagram;
  const added = changed<Package>({ id: newId(diagram, 'package'), name: fields.name }, fields);
  return { ...diagram, packages: [...diagram.packages, added] };
}

/** A new parent has to be a package of the diagram that is not the package itself or one inside it. */
export function changePackage(
  diagram: ClassDiagram,
  id: string,
  changes: Changes<Package>,
): ClassDiagram {
  const { parent } = changes;
  if (!knowsPackage(diagram, parent)) return diagram;
  if (parent && packagesInside(diagram, id).has(parent)) return diagram;
  return update(diagram, 'packages', id, (p) => changed(p, changes));
}

/** The packages that `changePackage` accepts as the parent of the package, in their order. */
export function allowedPackageParents(diagram: ClassDiagram, id: string): readonly Package[] {
  const inside = packagesInside(diagram, id);
  return diagram.packages.filter((p) => !inside.has(p.id));
}

/**
 * The classes and packages in the package stay: they go to the package it lies in, or to none when
 * it lies in none.
 */
export function removePackage(diagram: ClassDiagram, id: string): ClassDiagram {
  const left = diagram.packages.filter((p) => p.id !== id);
  if (left.length === diagram.packages.length) return diagram;
  // None for an unknown parent, and for a circle, which so ends with the package.
  const around = nestingOf(diagram.packages).parentOf.get(id);
  const packages = left.map((p) => (p.parent === id ? changed(p, { parent: around }) : p));
  const classes = diagram.classes.map((c) =>
    c.package === id ? changed(c, { package: around }) : c,
  );
  return { ...diagram, packages, classes };
}

export function addClass(diagram: ClassDiagram, fields: NewClass): ClassDiagram {
  if (!fields.name || !knowsPackage(diagram, fields.package)) return diagram;
  const added = changed<Class>(
    { id: newId(diagram, 'class'), name: fields.name, attributes: [], methods: [] },
    fields,
  );
  return { ...diagram, classes: [...diagram.classes, added] };
}

export function changeClass(
  diagram: ClassDiagram,
  id: string,
  changes: Changes<Class>,
): ClassDiagram {
  if (!knowsPackage(diagram, changes.package)) return diagram;
  return update(diagram, 'classes', id, (c) => changed(c, changes));
}

/** Removes the class and its relations. */
export function removeClass(diagram: ClassDiagram, id: string): ClassDiagram {
  const classes = diagram.classes.filter((c) => c.id !== id);
  if (classes.length === diagram.classes.length) return diagram;
  const relations = diagram.relations.filter((r) => r.from !== id && r.to !== id);
  return { ...diagram, classes, relations };
}

export function moveClass(diagram: ClassDiagram, id: string, position: Point): ClassDiagram {
  return changeClass(diagram, id, { position });
}

/**
 * Brings two or more classes to the left, right, top or bottom edge of the outermost of them, or to
 * the middle between these edges. Ids of other elements are ignored. What lies on each other
 * afterwards stays so.
 */
export function alignClasses(
  diagram: ClassDiagram,
  ids: readonly string[],
  alignment: Alignment,
): ClassDiagram {
  return arrange(diagram, ids, 2, (rects) => alignedPlaces(rects, alignment));
}

/**
 * Spreads three or more classes between the outermost edges, with the same gap from one to the next
 * and in the order of their middles. Without room for all, the gap is negative and they overlap.
 */
export function distributeClasses(
  diagram: ClassDiagram,
  ids: readonly string[],
  axis: Axis,
): ClassDiagram {
  return arrange(diagram, ids, 3, (rects) => distributedPlaces(rects, axis));
}

/** `undefined` takes the class out of its package; an unknown package changes nothing. */
export function setClassPackage(
  diagram: ClassDiagram,
  id: string,
  packageId: string | undefined,
): ClassDiagram {
  if (packageId !== undefined && !diagram.packages.some((p) => p.id === packageId)) return diagram;
  return changeClass(diagram, id, { package: packageId });
}

/**
 * Leaves everything to the automatic layout: positions of classes and packages, package sizes, and
 * the bends of relations.
 */
export function clearPositions(diagram: ClassDiagram): ClassDiagram {
  const classes = diagram.classes.map((c) => changed(c, { position: undefined }));
  const packages = diagram.packages.map((p) =>
    changed(p, { position: undefined, size: undefined }),
  );
  const relations = diagram.relations.map((r) => changed(r, { bends: undefined }));
  return same(classes, diagram.classes) &&
    same(packages, diagram.packages) &&
    same(relations, diagram.relations)
    ? diagram
    : { ...diagram, classes, packages, relations };
}

export function addValue(diagram: ClassDiagram, classId: string, value: string): ClassDiagram {
  if (!value) return diagram;
  return values(diagram, classId, (list) => [...list, value]);
}

/** An empty text changes nothing: a value is removed with `removeValue`. */
export function changeValue(
  diagram: ClassDiagram,
  classId: string,
  index: number,
  value: string,
): ClassDiagram {
  if (!value) return diagram;
  return values(diagram, classId, (list) => list.map((item, i) => (i === index ? value : item)));
}

/** The value at `from` to the place `to`; a place outside the list changes nothing. */
export function moveValue(
  diagram: ClassDiagram,
  classId: string,
  from: number,
  to: number,
): ClassDiagram {
  return values(diagram, classId, (list) => {
    if (list[from] === undefined || list[to] === undefined) return list;
    const next = [...list];
    next.splice(to, 0, ...next.splice(from, 1));
    return next;
  });
}

export function removeValue(diagram: ClassDiagram, classId: string, index: number): ClassDiagram {
  return values(diagram, classId, (list) => list.filter((_, i) => i !== index));
}

export function addAttribute(
  diagram: ClassDiagram,
  classId: string,
  attribute: Attribute,
): ClassDiagram {
  if (!attribute.name) return diagram;
  return members(diagram, classId, 'attributes', (list) => [...list, attribute]);
}

export function changeAttribute(
  diagram: ClassDiagram,
  classId: string,
  index: number,
  changes: Changes<Attribute>,
): ClassDiagram {
  return members(diagram, classId, 'attributes', (list) =>
    list.map((item, i) => (i === index ? changed(item, changes) : item)),
  );
}

export function removeAttribute(
  diagram: ClassDiagram,
  classId: string,
  index: number,
): ClassDiagram {
  return members(diagram, classId, 'attributes', (list) => list.filter((_, i) => i !== index));
}

export function addMethod(diagram: ClassDiagram, classId: string, method: Method): ClassDiagram {
  if (!method.name) return diagram;
  return members(diagram, classId, 'methods', (list) => [...list, method]);
}

export function changeMethod(
  diagram: ClassDiagram,
  classId: string,
  index: number,
  changes: Changes<Method>,
): ClassDiagram {
  return members(diagram, classId, 'methods', (list) =>
    list.map((item, i) => (i === index ? changed(item, changes) : item)),
  );
}

export function removeMethod(diagram: ClassDiagram, classId: string, index: number): ClassDiagram {
  return members(diagram, classId, 'methods', (list) => list.filter((_, i) => i !== index));
}

/** Both ends have to be classes of the diagram. */
export function addRelation(diagram: ClassDiagram, fields: NewRelation): ClassDiagram {
  const { kind, from, to } = fields;
  if (!isClass(diagram, from) || !isClass(diagram, to)) return diagram;
  const added = changed<Relation>({ id: newId(diagram, 'relation'), kind, from, to }, fields);
  return { ...diagram, relations: [...diagram.relations, added] };
}

/** A new end has to be a class of the diagram. Another end removes the bends. */
export function changeRelation(
  diagram: ClassDiagram,
  id: string,
  changes: Changes<Relation>,
): ClassDiagram {
  const unknown = [changes.from, changes.to].some((end) => end && !isClass(diagram, end));
  if (unknown) return diagram;
  return update(diagram, 'relations', id, (r) => {
    // They were placed for the old route.
    const relinked =
      (changes.from && changes.from !== r.from) || (changes.to && changes.to !== r.to);
    return changed(r, relinked ? { bends: undefined, ...changes } : changes);
  });
}

export function removeRelation(diagram: ClassDiagram, id: string): ClassDiagram {
  const relations = diagram.relations.filter((r) => r.id !== id);
  return relations.length === diagram.relations.length ? diagram : { ...diagram, relations };
}

/**
 * Adds a bend to the relation, before the one at `index`. The first one also stores where every
 * class and every empty package is, so that the ends stay where they are drawn. A relation of a
 * class to itself takes none.
 */
export function addBend(
  diagram: ClassDiagram,
  id: string,
  index: number,
  point: Point,
): ClassDiagram {
  const relation = diagram.relations.find((r) => r.id === id);
  if (!relation || relation.from === relation.to) return diagram;
  const before = relation.bends ?? [];
  const bends = bendInserted(before, index, point);
  if (bends === before) return diagram;
  return changeRelation(before.length === 0 ? pinned(diagram) : diagram, id, { bends });
}

/** The bend at `index` to another place; a place outside the list changes nothing. */
export function moveBend(
  diagram: ClassDiagram,
  id: string,
  index: number,
  point: Point,
): ClassDiagram {
  return update(diagram, 'relations', id, (r) =>
    changed(r, { bends: bendMoved(r.bends ?? [], index, point) }),
  );
}

export function removeBend(diagram: ClassDiagram, id: string, index: number): ClassDiagram {
  return update(diagram, 'relations', id, (r) =>
    changed(r, { bends: bendRemoved(r.bends ?? [], index) }),
  );
}

/**
 * `after`, which is `before` with classes moved, with the bends that move along: those of a relation
 * whose two ends are drawn elsewhere by the same offset. One call covers all that one change moved.
 */
export function moveBendsAlong(before: ClassDiagram, after: ClassDiagram): ClassDiagram {
  if (after === before || !before.relations.some((r) => r.bends)) return after;
  const was = layoutClassDiagram(before).elements;
  const now = layoutClassDiagram(after).elements;
  const offset = (id: string): Point | undefined => {
    const [a, b] = [was.get(id), now.get(id)];
    return a && b && { x: b.x - a.x, y: b.y - a.y };
  };
  const old = new Map(before.relations.map((r) => [r.id, r]));
  const relations = after.relations.map((r) => {
    const source = old.get(r.id);
    if (!source?.bends || source.from !== r.from || source.to !== r.to) return r;
    const [from, to] = [offset(r.from), offset(r.to)];
    if (!from || !to) return r;
    return changed(r, { bends: bendsAfterMove(source.bends, from, to) });
  });
  return same(relations, after.relations) ? after : { ...after, relations };
}

/** Stores where every class and every empty package without a position is drawn. */
function pinned(diagram: ClassDiagram): ClassDiagram {
  const { elements } = layoutClassDiagram(diagram);
  const at = (id: string): Point => {
    const { x, y } = elements.get(id)!;
    return { x, y };
  };
  let next = diagram;
  for (const c of diagram.classes) {
    if (!c.position) next = moveClass(next, c.id, at(c.id));
  }
  for (const p of diagram.packages) {
    if (p.position || diagram.classes.some((c) => c.package === p.id)) continue;
    next = changePackage(next, p.id, { position: at(p.id) });
  }
  return next;
}

/**
 * Moves the classes among `ids`, if there are at least `least`, to where `place` puts them. No class
 * changes its package. The automatic layout would arrange the rest anew around what has a position,
 * so a move also stores where every other class and every empty package is. A package with a given
 * position or size grows to hold the classes moved out of it.
 */
function arrange(
  diagram: ClassDiagram,
  ids: readonly string[],
  least: number,
  place: (rects: readonly Rect[]) => readonly Point[],
): ClassDiagram {
  const selected = diagram.classes.filter((c) => ids.includes(c.id));
  if (selected.length < least) return diagram;
  const { elements } = layoutClassDiagram(diagram);
  const rects = selected.map((c) => elements.get(c.id)!);
  const targets = new Map(
    place(rects).map((point, i) => [selected[i]!.id, roundPoint(point)] as const),
  );
  const moved = selected.filter((c, i) => {
    const { x, y } = targets.get(c.id)!;
    return x !== rects[i]!.x || y !== rects[i]!.y;
  });
  if (moved.length === 0) return diagram;

  let next = diagram;
  for (const c of diagram.classes) {
    const { x, y } = targets.get(c.id) ?? elements.get(c.id)!;
    if (targets.has(c.id) || !c.position) next = moveClass(next, c.id, { x, y });
  }
  for (const p of diagram.packages) {
    const box = elements.get(p.id)!;
    if (!diagram.classes.some((c) => c.package === p.id)) {
      if (!p.position) next = changePackage(next, p.id, { position: { x: box.x, y: box.y } });
      continue;
    }
    // Without either, the package follows its classes by itself.
    if (!p.position && !p.size) continue;
    const grown = moved
      .filter((c) => c.package === p.id)
      .reduce(
        (held, c) =>
          holding(held, elements.get(c.id)!, {
            ...elements.get(c.id)!,
            ...targets.get(c.id)!,
          }),
        box,
      );
    if (grown === box) continue;
    next = changePackage(next, p.id, {
      position: { x: grown.x, y: grown.y },
      ...(p.size ? { size: { width: grown.width, height: grown.height } } : {}),
    });
  }
  return moveBendsAlong(diagram, next);
}

/** The box of a package, grown on the sides a class moved out of; the same object if on none. */
function holding(box: Rect, before: Rect, after: Rect): Rect {
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  const x = after.x < box.x ? after.x - PACKAGE_PADDING : box.x;
  const y = after.y < before.y && after.y < box.y + PACKAGE_HEAD ? after.y - PACKAGE_HEAD : box.y;
  const far = after.x + after.width > right ? after.x + after.width + PACKAGE_PADDING : right;
  const low = after.y + after.height > bottom ? after.y + after.height + PACKAGE_PADDING : bottom;
  return x === box.x && y === box.y && far === right && low === bottom
    ? box
    : { x, y, width: far - x, height: low - y };
}

/** Without these an element cannot be read again. */
const REQUIRED: readonly string[] = [
  'name',
  'kind',
  'from',
  'to',
  'visibility',
  'attributes',
  'methods',
];
/** These are texts of every member; empty means not said. */
const MAY_BE_EMPTY: readonly string[] = ['type', 'params', 'returns'];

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
    const value = MAY_BE_EMPTY.includes(key) ? (given ?? '') : normalized(key, given);
    if (equal(result[key], value)) continue;
    differs = true;
    if (value === undefined) delete result[key];
    else result[key] = value;
  }
  return differs ? (result as T) : element;
}

function normalized(key: string, value: unknown): unknown {
  if (value === undefined || value === '' || value === false) return undefined;
  if (key === 'notes' || key === 'values') {
    const texts = (value as readonly string[]).filter((text) => text !== '');
    return texts.length > 0 ? texts : undefined;
  }
  if (key === 'position') return roundPoint(value as Point);
  if (key === 'bends') {
    const bends = (value as readonly Point[]).map(roundPoint);
    return bends.length > 0 ? bends : undefined;
  }
  if (key === 'size') {
    const { width, height } = value as { width: number; height: number };
    return {
      width: Math.max(0, Math.round(width)) + 0,
      height: Math.max(0, Math.round(height)) + 0,
    };
  }
  if (key === 'multiplicity') {
    const ends = Object.entries(value as object).filter(([, text]) => text);
    return ends.length > 0 ? Object.fromEntries(ends) : undefined;
  }
  return value;
}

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

function update<K extends 'packages' | 'classes' | 'relations'>(
  diagram: ClassDiagram,
  list: K,
  id: string,
  change: (element: ClassDiagram[K][number]) => ClassDiagram[K][number],
): ClassDiagram {
  const before: readonly ClassDiagram[K][number][] = diagram[list];
  const after = before.map((element) => (element.id === id ? change(element) : element));
  return same(before, after) ? diagram : { ...diagram, [list]: after };
}

/** `changed` compares the content and leaves no empty list behind. */
function values(
  diagram: ClassDiagram,
  classId: string,
  change: (list: readonly string[]) => readonly string[],
): ClassDiagram {
  return update(diagram, 'classes', classId, (c) => changed(c, { values: change(c.values ?? []) }));
}

function members<K extends 'attributes' | 'methods'>(
  diagram: ClassDiagram,
  classId: string,
  key: K,
  change: (list: readonly Class[K][number][]) => readonly Class[K][number][],
): ClassDiagram {
  return update(diagram, 'classes', classId, (c) => {
    const before: readonly Class[K][number][] = c[key];
    const after = change(before);
    return same(before, after) ? c : { ...c, [key]: after };
  });
}

const isClass = (diagram: ClassDiagram, id: string): boolean =>
  diagram.classes.some((c) => c.id === id);

/** Whether a class or package may name this package; none, also as empty text, is fine. */
const knowsPackage = (diagram: ClassDiagram, id: string | undefined): boolean =>
  !id || diagram.packages.some((p) => p.id === id);

/** The id and those of all packages that lie in it, however deep; safe for a circle of parents. */
function packagesInside({ packages }: ClassDiagram, id: string): ReadonlySet<string> {
  const found = new Set([id]);
  // A set is iterated including what is added during the loop.
  for (const holder of found) {
    for (const p of packages) if (p.parent === holder) found.add(p.id);
  }
  return found;
}

/**
 * An id no package, class, relation, note or frame has. Ids that are only referred to are taken too, so that a
 * new element does not silently repair a dangling reference.
 */
function newId(diagram: ClassDiagram, prefix: string): string {
  const { packages, classes, relations } = diagram;
  const taken = new Set([
    ...[...packages, ...classes, ...relations].map(({ id }) => id),
    ...packages.map((p) => p.parent),
    ...classes.map((c) => c.package),
    ...relations.flatMap(({ from, to }) => [from, to]),
    ...annotationIds(diagram),
  ]);
  let n = 1;
  while (taken.has(`${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
}
