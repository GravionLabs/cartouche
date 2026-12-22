// Room for cards that are higher or wider than the ones their places were given for.

import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { layoutClassDiagram } from './layout';
import type { Class, ClassDiagram } from './model';

/** A card or a package: what it takes up with the cards of the given places, and what it does now. */
interface Item {
  readonly before: Rect;
  readonly now: Rect;
  readonly id: string;
  /** Of a card in a package. */
  readonly package?: string;
}

const right = ({ x, width }: Rect): number => x + width;
const bottom = ({ y, height }: Rect): number => y + height;
const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);

/** Where to cut the drawing and how far to pull the two sides apart, by the place of the cut. */
type Cuts = Map<number, number>;

/**
 * `diagram` with nothing covered by what has grown: `before` gives the cards, by id, as they were
 * when their places were good; a card without one has not grown. Where a grown card or its package
 * would cover something that was clear of it, everything below it (or to its right) moves on by what
 * it has grown, so that the arrangement stays as it is. Without such a place `diagram` is returned;
 * otherwise every class and package has a position, and `moved` names the copy of each.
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
  const item = (id: string, group?: string): Item => ({
    id,
    package: group,
    before: small.elements.get(id)!,
    now: layout.elements.get(id)!,
  });
  const items = [
    ...diagram.packages.map(({ id }) => item(id)),
    ...diagram.classes.map((c) => item(c.id, c.package)),
  ];

  const down: Cuts = new Map();
  const across: Cuts = new Map();
  const cut = (cuts: Cuts, at: number, by: number) => cuts.set(at, Math.max(by, cuts.get(at) ?? 0));
  for (const a of items) {
    for (const b of items) {
      if (a === b || a.package === b.id || b.package === a.id) continue;
      if (overlaps(a.before, b.before) || !overlaps(a.now, b.now)) continue;
      if (b.before.y >= bottom(a.before)) {
        cut(down, bottom(a.before), bottom(a.now) - bottom(a.before));
      } else if (b.before.x >= right(a.before) && a.before.y < bottom(b.before)) {
        // One beside the other; what is above `a` is found from the side of `b`.
        cut(across, right(a.before), right(a.now) - right(a.before));
      }
    }
  }
  if (down.size === 0 && across.size === 0) return { diagram, moved: new Map() };

  const along = (cuts: Cuts, value: number) =>
    [...cuts].reduce((sum, [at, by]) => (at <= value ? sum + by : sum), value);
  const place = ({ x, y }: Point): Point => ({ x: along(across, x), y: along(down, y) });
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
          ...(p.size && {
            size: {
              width: along(across, right(rect)) - position.x,
              height: along(down, bottom(rect)) - position.y,
            },
          }),
        });
      }),
      classes: diagram.classes.map((c) =>
        copy(c, { ...c, position: place(layout.elements.get(c.id)!) }),
      ),
    },
    moved,
  };
}
