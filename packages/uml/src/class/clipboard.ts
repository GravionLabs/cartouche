// Taking a part of a class diagram over into the same or another one, as pure functions.

import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { addClass, addPackage, addRelation } from './edits';
import { layoutClassDiagram, PACKAGE_HEAD, PACKAGE_PADDING } from './layout';
import { CLASS_DIAGRAM_KIND, CLASS_DIAGRAM_VERSION, type ClassDiagram } from './model';

/** The room left between what was there and what is pasted beside it. */
const GAP = 40;

/**
 * The selected classes and packages as a diagram of their own, or `undefined` when there are none:
 * the classes of a selected package come with it, and so do the relations whose two ends are copied.
 * A class whose package is not copied is in none. Each element has the place it is drawn at.
 */
export function copyClassElements(
  diagram: ClassDiagram,
  ids: readonly string[],
): ClassDiagram | undefined {
  const selected = new Set(ids);
  const packages = diagram.packages.filter((p) => selected.has(p.id));
  const within = new Set(packages.map((p) => p.id));
  const classes = diagram.classes.filter(
    (c) => selected.has(c.id) || (c.package !== undefined && within.has(c.package)),
  );
  if (packages.length === 0 && classes.length === 0) return undefined;

  const { elements } = layoutClassDiagram(diagram);
  const at = (id: string): Point => {
    const { x, y } = elements.get(id)!;
    return { x, y };
  };
  const copied = new Set(classes.map((c) => c.id));
  return {
    kind: CLASS_DIAGRAM_KIND,
    version: CLASS_DIAGRAM_VERSION,
    name: diagram.name,
    packages: packages.map((p) => ({ ...p, position: at(p.id) })),
    classes: classes.map(({ package: own, ...c }) => ({
      ...c,
      ...(own !== undefined && within.has(own) ? { package: own } : {}),
      position: at(c.id),
    })),
    relations: diagram.relations.filter((r) => copied.has(r.from) && copied.has(r.to)),
  };
}

/**
 * The elements of `copy` added to the diagram under new ids; no element that was there changes.
 * `ids` are those of the added ones.
 *
 * A class or package is taken for the original of a copied one when it has its id and name. The
 * copies then stand beside the originals, and a copy whose package was not copied joins that of its
 * original. Without originals they stand around `middle`. They get free places as their positions
 * if what is there is then drawn where it was; else the automatic layout places them, as where a
 * position would move elements it places.
 */
export function pasteClassElements(
  diagram: ClassDiagram,
  copy: ClassDiagram,
  middle?: Point,
): { diagram: ClassDiagram; ids: readonly string[] } {
  if (copy.packages.length === 0 && copy.classes.length === 0) return { diagram, ids: [] };

  const original = (element: { readonly id: string; readonly name: string }) =>
    [...diagram.packages, ...diagram.classes].find(
      (e) => e.id === element.id && e.name === element.name,
    );
  const originals = [...copy.packages, ...copy.classes].flatMap((e) => original(e) ?? []);
  const drawn = layoutClassDiagram(diagram).elements;
  const shape = layoutClassDiagram(copy).elements;

  /** The package of the original of each copied class that joins it. */
  const joined = new Map<string, string>();
  for (const c of copy.classes) {
    if (copy.packages.some((p) => p.id === c.package)) continue;
    const source = diagram.classes.find((e) => e.id === c.id && e.name === c.name);
    if (diagram.packages.some((p) => p.id === source?.package)) joined.set(c.id, source!.package!);
  }

  const block = union([...copy.packages, ...copy.classes].map((e) => shape.get(e.id)!));
  const targets = new Set(joined.values());
  const obstacles = [...diagram.packages, ...diagram.classes]
    .filter((e) => !targets.has(e.id))
    .map((e) => drawn.get(e.id)!);
  const places = placesFor(
    block,
    obstacles,
    originals.length > 0 ? union(originals.map((e) => drawn.get(e.id)!)) : undefined,
    middle,
    // A package grows with its classes, and must not grow over what is not its own.
    [...targets].map((id) => ({
      box: drawn.get(id)!,
      foreign: obstacles.filter((other) => !overlaps(other, drawn.get(id)!)),
    })),
  );

  /** The diagram with the copies, their block at `place`; without one they have no positions. */
  const add = (place: Point | undefined) => {
    const moved = (id: string): Point => {
      const { x, y } = shape.get(id)!;
      return { x: x + place!.x - block.x, y: y + place!.y - block.y };
    };
    let next = diagram;
    const ids: string[] = [];
    const packageIds = new Map<string, string>();
    const classIds = new Map<string, string>();
    for (const { id, position: _, size, ...fields } of copy.packages) {
      next = addPackage(next, {
        ...fields,
        ...(place ? { position: moved(id), ...(size ? { size } : {}) } : {}),
      });
      packageIds.set(id, next.packages.at(-1)!.id);
      ids.push(next.packages.at(-1)!.id);
    }
    for (const { id, position: _, package: own, ...fields } of copy.classes) {
      // A package with a given size does not grow: a copy that would stick out of it stays outside.
      let target = own === undefined ? undefined : packageIds.get(own);
      const join = joined.get(id);
      if (join !== undefined) {
        const sized = diagram.packages.find((p) => p.id === join)!.size !== undefined;
        if (!sized || (place && inside({ ...shape.get(id)!, ...moved(id) }, drawn.get(join)!))) {
          target = join;
        }
      }
      next = addClass(next, {
        ...fields,
        ...(target === undefined ? {} : { package: target }),
        ...(place ? { position: moved(id) } : {}),
      });
      classIds.set(id, next.classes.at(-1)!.id);
      ids.push(next.classes.at(-1)!.id);
    }
    for (const { id: _, from, to, ...fields } of copy.relations) {
      const ends = { from: classIds.get(from), to: classIds.get(to) };
      if (ends.from === undefined || ends.to === undefined) continue;
      next = addRelation(next, { ...fields, from: ends.from, to: ends.to });
      ids.push(next.relations.at(-1)!.id);
    }
    return { diagram: next, ids };
  };

  /** Whether all that was there is drawn where it was; a joined package may have grown. */
  const unmoved = (next: ClassDiagram): boolean => {
    const after = layoutClassDiagram(next).elements;
    return [...diagram.packages, ...diagram.classes].every(({ id }) => {
      const [a, b] = [drawn.get(id)!, after.get(id)!];
      const same = a.x === b.x && a.y === b.y;
      return same && (targets.has(id) || (a.width === b.width && a.height === b.height));
    });
  };

  for (const place of places) {
    const result = add(place);
    if (unmoved(result.diagram)) return result;
  }
  return add(undefined);
}

interface Grown {
  readonly box: Rect;
  readonly foreign: readonly Rect[];
}

/**
 * Places for a block that cover nothing, the best first: beside `originals`, to their right or else
 * below them; without, around `middle`, the nearest first.
 */
function placesFor(
  block: Rect,
  obstacles: readonly Rect[],
  originals: Rect | undefined,
  middle: Point | undefined,
  grown: readonly Grown[],
): readonly Point[] {
  const { width, height } = block;
  const slide = (start: Point, past: (other: Rect) => Partial<Point>): Rect => {
    let rect = { ...start, width, height };
    for (;;) {
      const other = obstacles.find((candidate) => overlaps(rect, candidate));
      if (!other) return rect;
      rect = { ...rect, ...past(other) };
    }
  };
  const right = (from: Point) => slide(from, (o) => ({ x: o.x + o.width + GAP }));
  const down = (from: Point) => slide(from, (o) => ({ y: o.y + o.height + GAP }));
  const fits = (rect: Rect) =>
    grown.every(({ box, foreign }) => {
      const after = union([
        box,
        {
          x: rect.x - PACKAGE_PADDING,
          y: rect.y - PACKAGE_HEAD,
          width: rect.width + 2 * PACKAGE_PADDING,
          height: rect.height + PACKAGE_HEAD + PACKAGE_PADDING,
        },
      ]);
      return !foreign.some((other) => overlaps(after, other));
    });

  if (originals) {
    const places = [
      right({ x: originals.x + originals.width + GAP, y: originals.y }),
      down({ x: originals.x, y: originals.y + originals.height + GAP }),
    ];
    const fitting = places.filter(fits);
    return fitting.length > 0 ? fitting : places.slice(0, 1);
  }
  const all = obstacles.length > 0 ? union(obstacles) : undefined;
  const start = middle
    ? { x: Math.round(middle.x - width / 2), y: Math.round(middle.y - height / 2) }
    : { x: all ? all.x + all.width + GAP : 0, y: all ? all.y : 0 };
  const distance = (r: Rect) => Math.hypot(r.x - start.x, r.y - start.y);
  return [
    right(start),
    down(start),
    slide(start, (o) => ({ x: o.x - GAP - width })),
    slide(start, (o) => ({ y: o.y - GAP - height })),
  ].sort((a, b) => distance(a) - distance(b));
}

function union(rects: readonly Rect[]): Rect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    width: Math.max(...rects.map((r) => r.x + r.width)) - x,
    height: Math.max(...rects.map((r) => r.y + r.height)) - y,
  };
}

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const inside = (a: Rect, b: Rect): boolean =>
  a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;
