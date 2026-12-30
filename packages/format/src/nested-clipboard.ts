// Copying and pasting elements that lie in others, in whatever diagram has them.

import { placesFor, unionRects } from './arrange';
import { ancestorsOf, nestingOf, type Placeable } from './nesting';
import { coversElements } from './overlaps';
import type { Point, Rect } from './point';

/**
 * The selected elements and those inside them, or `undefined` when there are none. One whose parent
 * is not copied is in none. Each without others inside has the place `rects` draws it at.
 */
export function copyNested<E extends Placeable>(
  elements: readonly E[],
  rects: ReadonlyMap<string, Rect>,
  ids: readonly string[],
): readonly E[] | undefined {
  const selected = new Set(ids);
  const nesting = nestingOf(elements);
  const chosen = elements.filter(
    ({ id }) => selected.has(id) || ancestorsOf(nesting, id).some((a) => selected.has(a)),
  );
  if (chosen.length === 0) return undefined;

  const copied = new Set(chosen.map(({ id }) => id));
  return chosen.map((element) => {
    const { parent: _parent, position: _position, ...fields } = element;
    const parent = nesting.parentOf.get(element.id);
    const { x, y } = rects.get(element.id)!;
    return {
      ...fields,
      ...(parent !== undefined && copied.has(parent) ? { parent } : {}),
      ...(nesting.childrenOf.has(element.id) ? {} : { position: { x, y } }),
    } as unknown as E;
  });
}

/** What a kind tells about its diagrams, so that copied elements can be pasted into one. */
export interface NestedPasting<D, E extends Placeable> {
  readonly elements: (diagram: D) => readonly E[];
  /** Where the layout draws each element. */
  readonly rects: (diagram: D) => ReadonlyMap<string, Rect>;
  /** Whether `element`, which has the id of the copied one, is its original. */
  readonly isOriginal: (element: E, copied: E) => boolean;
  /** Adds an element like this one, which has no parent, under a new id, as the last. */
  readonly add: (diagram: D, like: E) => D;
  /** Left out by a kind whose elements lie in no other. */
  readonly setParent?: (diagram: D, id: string, parent: string) => D;
  /**
   * The lines of `copy` added between the added elements; `idOf` has the new id of each copied one.
   * `lineIds` has the new id of each added line, by its id in the copy.
   */
  readonly addLines: (
    diagram: D,
    copy: D,
    idOf: ReadonlyMap<string, string>,
  ) => { diagram: D; lineIds: ReadonlyMap<string, string> };
}

/** What pasting gives in every kind. */
export interface PastedPart<D> {
  readonly diagram: D;
  /** The ids of the added elements and lines. */
  readonly ids: readonly string[];
  /** The new id of each added element and line, by its id in the copy; the elements first. */
  readonly idOf: ReadonlyMap<string, string>;
}

/**
 * The elements of `copy` added to the diagram under new ids; no element that was there changes.
 * `ids` are those of the added ones.
 *
 * Where the diagram has the originals, the copies stand beside them, and a copy whose parent was
 * not copied joins that of its original. Without originals they stand around `middle`. They get
 * free places as their positions if what is there is then drawn where it was; else the automatic
 * layout places them, as where a position would move elements it places.
 */
export function pasteNested<D, E extends Placeable>(
  kind: NestedPasting<D, E>,
  diagram: D,
  copy: D,
  middle?: Point,
): PastedPart<D> {
  const present = kind.elements(diagram);
  const copies = kind.elements(copy);
  if (copies.length === 0) return { diagram, ids: [], idOf: new Map() };

  const original = (copied: E) =>
    present.find((e) => e.id === copied.id && kind.isOriginal(e, copied));
  const originals = copies.flatMap((e) => original(e) ?? []);
  const there = nestingOf(present);
  const own = nestingOf(copies);
  const drawn = kind.rects(diagram);
  const shape = kind.rects(copy);

  /** The parent of the original of each copied element that joins it. */
  const joined = new Map<string, string>();
  for (const element of own.roots) {
    const source = original(element);
    const parent = source && there.parentOf.get(source.id);
    if (parent !== undefined) joined.set(element.id, parent);
  }
  /** The elements that grow with what joins them. */
  const targets = new Set([...joined.values()].flatMap((id) => [id, ...ancestorsOf(there, id)]));

  const block = unionRects(copies.map((e) => shape.get(e.id)!));
  const places = placesFor(
    block,
    present.filter((e) => !targets.has(e.id)).map((e) => drawn.get(e.id)!),
    originals.length > 0 ? unionRects(originals.map((e) => drawn.get(e.id)!)) : undefined,
    middle,
  );

  /** The diagram with the copies, their block at `place`; without one they have no positions. */
  const add = (place: Point | undefined) => {
    let next = diagram;
    const idOf = new Map<string, string>();
    for (const element of copies) {
      const { parent: _parent, position: _position, ...fields } = element;
      const { x, y } = shape.get(element.id)!;
      const position = place &&
        !own.childrenOf.has(element.id) && {
          x: x + place.x - block.x,
          y: y + place.y - block.y,
        };
      next = kind.add(next, { ...fields, ...(position ? { position } : {}) } as unknown as E);
      idOf.set(element.id, kind.elements(next).at(-1)!.id);
    }
    // Only now, as a parent may follow what lies in it.
    for (const { id } of copies) {
      const inside = own.parentOf.get(id);
      const parent = inside === undefined ? joined.get(id) : idOf.get(inside);
      if (parent !== undefined && kind.setParent)
        next = kind.setParent(next, idOf.get(id)!, parent);
    }
    const lines = kind.addLines(next, copy, idOf);
    const all = new Map([...idOf, ...lines.lineIds]);
    return { diagram: lines.diagram, ids: [...all.values()], idOf: all };
  };

  /** Whether all that was there is drawn where it was, but for the elements that have grown. */
  const unmoved = (next: D): boolean => {
    const after = kind.rects(next);
    return present.every(({ id }) => {
      if (targets.has(id)) return true;
      const [a, b] = [drawn.get(id)!, after.get(id)!];
      return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
    });
  };

  for (const place of places) {
    const result = add(place);
    const next = result.diagram;
    if (unmoved(next) && !coversElements(present, kind.elements(next), drawn, kind.rects(next))) {
      return result;
    }
  }
  return add(undefined);
}
