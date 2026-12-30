// The parts of the edits of diagrams whose elements lie in others, as pure functions. A kind says
// which of its elements hold others. A list that nothing changes comes back as it was given.

import { isNodeColor } from './color';
import { ancestorsOf, nestingOf, type Placeable } from './nesting';
import { type Point, type Rect, roundPoint } from './point';

/** Whether others may lie in the element. */
type Holds<E> = (element: E) => boolean;

/** What {@link changed} knows about the fields of a kind. */
export interface FieldRules {
  /** Without these an element cannot be read again. */
  readonly required: readonly string[];
  /** The values that are the same as an absent one and are not stored. */
  readonly defaults?: Readonly<Record<string, unknown>>;
}

/**
 * The element with the changes, in the form a reader gives it: unset rather than empty, `false` or
 * a default, whole numbers. The element itself when that changes nothing. The id never changes.
 */
export function changed<T extends object>(
  element: T,
  changes: object,
  { required, defaults = {} }: FieldRules,
): T {
  const result: Record<string, unknown> = { ...(element as Record<string, unknown>) };
  let differs = false;
  for (const [key, given] of Object.entries(changes)) {
    if (key === 'id') continue;
    if (required.includes(key) && !given) continue;
    if (key === 'color' && given && !isNodeColor(given)) continue;
    if (key === 'position' && given && !isFinitePoint(given as Point)) continue;
    const value =
      given === '' || given === false || (Object.hasOwn(defaults, key) && given === defaults[key])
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

/** Whether two lists hold the same elements, by identity. */
export const sameItems = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a.length === b.length && a.every((item, i) => item === b[i]);

/** A name as part of an id: lower case, letters and digits of any script, words joined by `-`. */
export const slug = (name: string): string =>
  name
    .normalize('NFKD')
    // The accents that NFKD splits off Latin, Greek and Cyrillic letters.
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');

/** `base`, or `base-2`, `base-3` and so on: the first that is not taken. */
export function freeId(base: string, taken: ReadonlySet<string | undefined>): string {
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  return id;
}

/** A position of what others lie in is not stored: it follows from them. */
export function withoutPositionsOfHolding<E extends Placeable>(
  elements: readonly E[],
  holds: Holds<E>,
): readonly E[] {
  const holding = holdingIds(elements, holds);
  const result = elements.map((e) =>
    holding.has(e.id) ? changed(e, { position: undefined }, NONE_REQUIRED) : e,
  );
  return sameItems(result, elements) ? elements : result;
}

/**
 * Moves the element and those in it by the offset `by`. One that others lie in has no position of
 * its own, so only theirs change. `places` says where elements without a position are drawn; one
 * that is neither there nor has a position stays with the automatic layout.
 */
export function movedNested<E extends Placeable>(
  elements: readonly E[],
  holds: Holds<E>,
  id: string,
  by: Point,
  places: ReadonlyMap<string, Point>,
): readonly E[] {
  if (!isFinitePoint(by)) return elements;
  const offset = roundPoint(by);
  if (offset.x === 0 && offset.y === 0) return elements;
  const moved = withElementsInside(elements, id);
  const holding = holdingIds(elements, holds);
  const result = elements.map((e) => {
    if (!moved.has(e.id) || holding.has(e.id)) return e;
    const from = e.position ?? places.get(e.id);
    if (!from) return e;
    const position = { x: within(from.x + offset.x), y: within(from.y + offset.y) };
    return changed(e, { position }, NONE_REQUIRED);
  });
  return sameItems(result, elements) ? elements : result;
}

/** The elements that take all of these: neither one of them nor in one, and able to hold others. */
export function allowedNestedParents<E extends Placeable>(
  elements: readonly E[],
  holds: Holds<E>,
  ids: string | readonly string[],
): readonly E[] {
  const moved = outermost(elements, ids);
  if (moved.length === 0) return [];
  const inside = new Set(moved.flatMap(({ id }) => [...withElementsInside(elements, id)]));
  return elements.filter((e) => holds(e) && !inside.has(e.id));
}

/**
 * Puts the elements into `parent`, or with `undefined` out of the one they lie in. Their positions
 * stay. One that lies in another of them stays in it. Nothing changes unless the parent is among
 * {@link allowedNestedParents}.
 */
export function withParent<E extends Placeable>(
  elements: readonly E[],
  holds: Holds<E>,
  ids: string | readonly string[],
  parent: string | undefined,
): readonly E[] {
  const allowed = allowedNestedParents(elements, holds, ids);
  if (parent && !allowed.some(({ id }) => id === parent)) return elements;
  const chosen = new Set(outermost(elements, ids).map(({ id }) => id));
  const result = elements.map((e) =>
    chosen.has(e.id) ? changed(e, { parent: parent || undefined }, NONE_REQUIRED) : e,
  );
  return sameItems(result, elements) ? elements : withoutPositionsOfHolding(result, holds);
}

/** Removes the element; what lies in it moves to its parent. */
export function withoutElement<E extends Placeable>(
  elements: readonly E[],
  holds: Holds<E>,
  id: string,
): readonly E[] {
  const removed = elements.find((e) => e.id === id);
  if (!removed) return elements;
  // A parent that was the element itself, where it lay in itself, is gone with it.
  const outer = removed.parent === id ? undefined : removed.parent;
  const result = elements
    .filter((e) => e !== removed)
    .map((e) =>
      // Not into itself, as where two lie in each other.
      e.parent === id
        ? changed(e, { parent: outer === e.id ? undefined : outer }, NONE_REQUIRED)
        : e,
    );
  return withoutPositionsOfHolding(result, holds);
}

/**
 * Moves the elements among `ids` to where `place` puts them, if at least `least` of them lie in none
 * of the others and these all have the same parent; what lies in one goes with it. The automatic
 * layout would arrange the rest anew around what has a position, so a move also stores where every
 * other element is. `draw` says where the layout draws each element.
 */
export function arrangedNested<E extends Placeable>(
  elements: readonly E[],
  holds: Holds<E>,
  ids: readonly string[],
  least: number,
  draw: () => ReadonlyMap<string, Rect>,
  place: (rects: readonly Rect[]) => readonly Point[],
): readonly E[] {
  const chosen = outermost(elements, ids);
  const { parentOf } = nestingOf(elements);
  if (chosen.length < least || new Set(chosen.map(({ id }) => parentOf.get(id))).size > 1) {
    return elements;
  }
  const drawn = draw();
  const rects = chosen.map(({ id }) => drawn.get(id)!);
  const offsets = new Map<string, Point>();
  place(rects).forEach((point, i) => {
    const to = roundPoint(point);
    const by = { x: to.x - rects[i]!.x, y: to.y - rects[i]!.y };
    if (by.x === 0 && by.y === 0) return;
    for (const id of withElementsInside(elements, chosen[i]!.id)) offsets.set(id, by);
  });
  if (offsets.size === 0) return elements;

  const holding = holdingIds(elements, holds);
  return elements.map((e) => {
    const by = offsets.get(e.id);
    if (holding.has(e.id) || (!by && e.position)) return e;
    const { x, y } = drawn.get(e.id)!;
    const position = { x: x + (by?.x ?? 0), y: y + (by?.y ?? 0) };
    return changed(e, { position }, NONE_REQUIRED);
  });
}

const NONE_REQUIRED: FieldRules = { required: [] };

/** The elements among `ids` that lie in no other of them, in the order of the diagram. */
function outermost<E extends Placeable>(
  elements: readonly E[],
  ids: string | readonly string[],
): readonly E[] {
  const chosen = new Set(typeof ids === 'string' ? [ids] : ids);
  const nesting = nestingOf(elements);
  return elements.filter(
    ({ id }) => chosen.has(id) && !ancestorsOf(nesting, id).some((a) => chosen.has(a)),
  );
}

/** The id and those of all elements that lie in it, however deep; safe for a circle of parents. */
function withElementsInside(elements: readonly Placeable[], id: string): ReadonlySet<string> {
  const found = new Set([id]);
  // A set is iterated including what is added during the loop.
  for (const holder of found) {
    for (const e of elements) if (e.parent === holder) found.add(e.id);
  }
  return found;
}

/** The ids of those that may hold others and do: a reader refuses a position of one. */
function holdingIds<E extends Placeable>(
  elements: readonly E[],
  holds: Holds<E>,
): ReadonlySet<string> {
  const parents = new Set(elements.map(({ parent }) => parent));
  return new Set(elements.filter((e) => holds(e) && parents.has(e.id)).map(({ id }) => id));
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
