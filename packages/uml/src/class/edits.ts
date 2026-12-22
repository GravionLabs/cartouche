// The changes of a class diagram as pure functions. Each returns a new diagram and leaves its input
// unchanged; when nothing changes, e.g. for an unknown id, it returns the diagram it got. An added
// element is the last of its list.

import { type Point, roundPoint } from '@gravionlabs/cartouche-format';
import type { Attribute, Class, ClassDiagram, Method, Package, Relation } from './model';

/** Fields to set; a field set to `undefined` is removed, unless the element needs it. */
export type Changes<T> = { readonly [K in Exclude<keyof T, 'id'>]?: T[K] | undefined };

export type NewPackage = Omit<Package, 'id'>;
export type NewClass = Omit<Class, 'id' | 'attributes' | 'methods'> &
  Partial<Pick<Class, 'attributes' | 'methods'>>;
export type NewRelation = Omit<Relation, 'id'>;

export function addPackage(diagram: ClassDiagram, fields: NewPackage): ClassDiagram {
  if (!fields.name) return diagram;
  const added = changed<Package>({ id: newId(diagram, 'package'), name: fields.name }, fields);
  return { ...diagram, packages: [...diagram.packages, added] };
}

export function changePackage(
  diagram: ClassDiagram,
  id: string,
  changes: Changes<Package>,
): ClassDiagram {
  return update(diagram, 'packages', id, (p) => changed(p, changes));
}

/** The classes of the package stay, without a package. */
export function removePackage(diagram: ClassDiagram, id: string): ClassDiagram {
  const packages = diagram.packages.filter((p) => p.id !== id);
  if (packages.length === diagram.packages.length) return diagram;
  const classes = diagram.classes.map((c) =>
    c.package === id ? changed(c, { package: undefined }) : c,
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

/** `undefined` takes the class out of its package; an unknown package changes nothing. */
export function setClassPackage(
  diagram: ClassDiagram,
  id: string,
  packageId: string | undefined,
): ClassDiagram {
  if (packageId !== undefined && !diagram.packages.some((p) => p.id === packageId)) return diagram;
  return changeClass(diagram, id, { package: packageId });
}

/** Leaves everything to the automatic layout: positions of classes and packages, and package sizes. */
export function clearPositions(diagram: ClassDiagram): ClassDiagram {
  const classes = diagram.classes.map((c) => changed(c, { position: undefined }));
  const packages = diagram.packages.map((p) =>
    changed(p, { position: undefined, size: undefined }),
  );
  return same(classes, diagram.classes) && same(packages, diagram.packages)
    ? diagram
    : { ...diagram, classes, packages };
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

/** A new end has to be a class of the diagram. */
export function changeRelation(
  diagram: ClassDiagram,
  id: string,
  changes: Changes<Relation>,
): ClassDiagram {
  const unknown = [changes.from, changes.to].some((end) => end && !isClass(diagram, end));
  if (unknown) return diagram;
  return update(diagram, 'relations', id, (r) => changed(r, changes));
}

export function removeRelation(diagram: ClassDiagram, id: string): ClassDiagram {
  const relations = diagram.relations.filter((r) => r.id !== id);
  return relations.length === diagram.relations.length ? diagram : { ...diagram, relations };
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

/** Whether a class may name this package; none, also as empty text, is fine. */
const knowsPackage = (diagram: ClassDiagram, id: string | undefined): boolean =>
  !id || diagram.packages.some((p) => p.id === id);

/**
 * An id no package, class or relation has. Ids that are only referred to are taken too, so that a
 * new element does not silently repair a dangling reference.
 */
function newId({ packages, classes, relations }: ClassDiagram, prefix: string): string {
  const taken = new Set([
    ...[...packages, ...classes, ...relations].map(({ id }) => id),
    ...classes.map((c) => c.package),
    ...relations.flatMap(({ from, to }) => [from, to]),
  ]);
  let n = 1;
  while (taken.has(`${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
}
