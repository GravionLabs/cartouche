// Room for cards that are higher or wider than the ones their places were given for.

import { type Grown, roomFor } from '@gravionlabs/cartouche-drawing';
import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { layoutClassDiagram } from './layout';
import type { Class, ClassDiagram } from './model';

const cornerOf = ({ x, y, width, height }: Rect): Point => ({ x: x + width, y: y + height });
const sizeBetween = (from: Point, to: Point) => ({ width: to.x - from.x, height: to.y - from.y });

/**
 * `diagram` with nothing covered by what has grown: `before` gives the cards, by id, as they were
 * when their places were good; a card without one has not grown. Where a grown card or its package
 * would cover something that was clear of it, everything below it (or to its right) moves on by what
 * it has grown, so that the arrangement stays as it is, the bends of relations included. Without such
 * a place `diagram` is returned; otherwise every class and package has a position, and `moved` names
 * the copy of each, also that of each relation with bends.
 */
export function spread(
  diagram: ClassDiagram,
  before: ReadonlyMap<string, Class>,
): { diagram: ClassDiagram; moved: ReadonlyMap<object, object> } {
  const layout = layoutClassDiagram(diagram);
  const corner = (id: string): Point => {
    const { x, y } = layout.elements.get(id)!;
    return { x, y };
  };
  const pinned: ClassDiagram = {
    ...diagram,
    packages: diagram.packages.map((p) => ({ ...p, position: corner(p.id) })),
    classes: diagram.classes.map((c) => ({ ...c, position: corner(c.id) })),
  };
  const small = layoutClassDiagram({
    ...pinned,
    classes: pinned.classes.map((c) => {
      const old = before.get(c.id);
      return old ? { ...old, package: c.package, position: c.position } : c;
    }),
  });
  const item = (id: string, group?: string): Grown => ({
    id,
    group,
    before: small.elements.get(id)!,
    now: layout.elements.get(id)!,
  });
  const items = [
    ...diagram.packages.map(({ id }) => item(id)),
    ...diagram.classes.map((c) => item(c.id, c.package)),
  ];

  const place = roomFor(items);
  if (!place) return { diagram, moved: new Map() };

  const moved = new Map<object, object>();
  const copy = <T extends object>(old: T, value: T): T => {
    moved.set(old, value);
    return value;
  };
  return {
    diagram: {
      ...diagram,
      // A package without a size takes it from its classes; a given one grows with the cuts in it.
      packages: diagram.packages.map((p) => {
        const rect = small.elements.get(p.id)!;
        const position = place(rect);
        return copy(p, {
          ...p,
          position,
          ...(p.size && { size: sizeBetween(position, place(cornerOf(rect))) }),
        });
      }),
      classes: diagram.classes.map((c) =>
        copy(c, { ...c, position: place(layout.elements.get(c.id)!) }),
      ),
      relations: diagram.relations.map((r) =>
        r.bends ? copy(r, { ...r, bends: r.bends.map(place) }) : r,
      ),
    },
    moved,
  };
}
