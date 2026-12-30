// Taking a part of a class diagram over into the same or another one, as pure functions.

import {
  ancestorsOf,
  nestingOf,
  overlaps,
  placesFor,
  type Point,
  shiftedBends,
  type Rect,
  type Size,
  unionRects as union,
} from '@gravionlabs/cartouche-format';
import { addClass, addPackage, addRelation, changePackage } from './edits';
import { growsWithContent, layoutClassDiagram, PACKAGE_HEAD, PACKAGE_PADDING } from './layout';
import {
  CLASS_DIAGRAM_KIND,
  CLASS_DIAGRAM_VERSION,
  type ClassDiagram,
  type Package,
} from './model';

/**
 * The selected classes and packages as a diagram of their own, or `undefined` when there are none:
 * the packages and classes inside a selected package come with it, and so do the relations whose two
 * ends are copied, with their bends. A class or package whose package is not copied is in none. Each
 * element has the place it is drawn at.
 */
export function copyClassElements(
  diagram: ClassDiagram,
  ids: readonly string[],
): ClassDiagram | undefined {
  const selected = new Set(ids);
  const nesting = nestingOf(diagram.packages);
  const packages = diagram.packages.filter(({ id }) =>
    [id, ...ancestorsOf(nesting, id)].some((at) => selected.has(at)),
  );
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
  const sizeOf = (id: string): Size => {
    const { width, height } = elements.get(id)!;
    return { width, height };
  };
  const copied = new Set(classes.map((c) => c.id));
  return {
    kind: CLASS_DIAGRAM_KIND,
    version: CLASS_DIAGRAM_VERSION,
    name: diagram.name,
    packages: packages.map((p) => {
      const { parent: _, ...fields } = p;
      const parent = nesting.parentOf.get(p.id);
      return {
        ...fields,
        ...(parent !== undefined && within.has(parent) ? { parent } : {}),
        position: at(p.id),
        // As drawn: alone, the copy would not grow over a given size.
        ...(p.size ? { size: sizeOf(p.id) } : {}),
      };
    }),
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
 * position would move elements it places. The bends of the added relations move with their block;
 * without a place they have none.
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
  const own = nestingOf(copy.packages).parentOf;
  const there = nestingOf(diagram.packages);
  /** The parent of the original of a copied package, which the copy joins. */
  const parentOfOriginal = (copied: Package): string | undefined => {
    const source = diagram.packages.find((p) => p.id === copied.id && p.name === copied.name);
    return source && there.parentOf.get(source.id);
  };

  const block = union([...copy.packages, ...copy.classes].map((e) => shape.get(e.id)!));
  /**
   * The packages that get a copy, right in them or deeper inside, with how many packages lie between:
   * they may grow, and the copies stand in them.
   */
  const targets = new Map<string, number>();
  const joinedPackages = copy.packages.flatMap((p) =>
    own.has(p.id) ? [] : (parentOfOriginal(p) ?? []),
  );
  for (const target of [...joined.values(), ...joinedPackages]) {
    [target, ...ancestorsOf(there, target)].forEach((id, between) =>
      targets.set(id, Math.max(between, targets.get(id) ?? 0)),
    );
  }
  const obstacles = [...diagram.packages, ...diagram.classes]
    .filter((e) => !targets.has(e.id))
    .map((e) => drawn.get(e.id)!);
  const places = placesFor(
    block,
    obstacles,
    originals.length > 0 ? union(originals.map((e) => drawn.get(e.id)!)) : undefined,
    middle,
    // A package grows with its classes, and must not grow over what is not its own.
    growsFreely(
      [...targets].map(([id, between]) => ({
        box: drawn.get(id)!,
        between,
        foreign: obstacles.filter((other) => !overlaps(other, drawn.get(id)!)),
      })),
    ),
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
    for (const { id, parent: _parent, position: _, size, ...fields } of copy.packages) {
      next = addPackage(next, {
        ...fields,
        ...(place ? { position: moved(id), ...(size ? { size } : {}) } : {}),
      });
      packageIds.set(id, next.packages.at(-1)!.id);
      ids.push(next.packages.at(-1)!.id);
    }
    // Only now, as a parent may follow what lies in it.
    for (const p of copy.packages) {
      const inside = own.get(p.id);
      const parent = inside === undefined ? parentOfOriginal(p) : packageIds.get(inside);
      if (parent !== undefined) next = changePackage(next, packageIds.get(p.id)!, { parent });
    }
    for (const { id, position: _, package: own, ...fields } of copy.classes) {
      // A package that keeps its given size does not grow: a copy that would stick out of it stays outside.
      let target = own === undefined ? undefined : packageIds.get(own);
      const join = joined.get(id);
      if (join !== undefined) {
        const sized =
          diagram.packages.find((p) => p.id === join)!.size !== undefined &&
          !growsWithContent(there, join);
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
    const offset = place && { x: place.x - block.x, y: place.y - block.y };
    for (const { id: _, from, to, bends, ...fields } of copy.relations) {
      const ends = { from: classIds.get(from), to: classIds.get(to) };
      if (ends.from === undefined || ends.to === undefined) continue;
      next = addRelation(next, {
        ...fields,
        from: ends.from,
        to: ends.to,
        ...(offset && bends ? { bends: shiftedBends(bends, offset) } : {}),
      });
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
  /** How many packages lie between this one and the block. */
  readonly between: number;
  readonly foreign: readonly Rect[];
}

/** Whether the packages can grow to hold the block at a place without covering what is not theirs. */
const growsFreely =
  (grown: readonly Grown[]) =>
  (rect: Rect): boolean =>
    grown.every(({ box, between, foreign }) => {
      // Each package between the block and this one adds its own room.
      const [padding, head] = [PACKAGE_PADDING * (between + 1), PACKAGE_HEAD * (between + 1)];
      const after = union([
        box,
        {
          x: rect.x - padding,
          y: rect.y - head,
          width: rect.width + 2 * padding,
          height: rect.height + head + padding,
        },
      ]);
      return !foreign.some((other) => overlaps(after, other));
    });

const inside = (a: Rect, b: Rect): boolean =>
  a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;
