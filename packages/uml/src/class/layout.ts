import { textSize } from '@gravionlabs/cartouche-drawing';
import {
  type DiagramLayout,
  type GraphEdge,
  type GraphNode,
  type Point,
  type Rect,
  SPACING_GAPS,
  type Size,
  isHorizontal,
  layoutGraph,
} from '@gravionlabs/cartouche-format';
import type { Class, ClassDiagram, Package, Relation } from './model';
import { textRoom } from './room';
import { classSize } from './size';

/** Room between the border of a package and its classes; at the top also for its name. */
export const PACKAGE_PADDING = 24;
export const PACKAGE_HEAD = 32;
const MIN_PACKAGE: Size = { width: 200, height: 120 };
/** How far apart relations between the same two classes run. */
const PARALLEL_GAP = 16;
/** How far the loop of a relation of a class to itself reaches out. */
const LOOP = 32;

export interface ClassDiagramLayout extends DiagramLayout {
  /**
   * The line of each relation by its id, from the border of `from` to the border of `to`. A
   * relation to an unknown class has none.
   */
  readonly routes: ReadonlyMap<string, readonly Point[]>;
}

/** The classes of one package, or a class without one: one node of the outer graph. */
interface Block {
  /** The id of the package, or of the class without one. */
  readonly id: string;
  readonly package?: Package;
  readonly classes: readonly Class[];
}

/**
 * Places every class, package and relation. Given positions and sizes are kept; the same diagram
 * gives the same layout, in whole pixels.
 *
 * It works in two steps, so that packages do not overlap: the classes of a package are placed among
 * themselves, then the packages and the classes without one. What has a given position stays; what
 * is placed automatically goes to the right of it, or into the free room of a package whose size is
 * given. Inside a package with given positions it goes below instead, if to the right something of
 * another package or without one is in the way.
 *
 * Between two related classes it leaves room for the labels and multiplicities of their relations.
 */
export function layoutClassDiagram(diagram: ClassDiagram): ClassDiagramLayout {
  const options = { direction: diagram.direction, spacing: diagram.spacing };
  const { node: gap, layer } = SPACING_GAPS[diagram.spacing ?? 'normal'];
  const across = isHorizontal(options.direction ?? 'top-bottom');
  const sizes = new Map(diagram.classes.map((c) => [c.id, classSize(c)]));
  const links = diagram.relations.filter(
    ({ from, to }) => from !== to && sizes.has(from) && sizes.has(to),
  );

  const pairs = byPair(links);
  const rooms = new Map([...pairs].map(([key, pair]) => [key, textRoom(pair)]));
  /** The room the relations between any of the one and any of the other classes need. */
  const roomBetween = (some: readonly string[], others: readonly string[]): Size => {
    let width = 0;
    let height = 0;
    for (const from of some) {
      for (const to of others) {
        const room = rooms.get(pairOf({ from, to }));
        width = Math.max(width, room?.width ?? 0);
        height = Math.max(height, room?.height ?? 0);
      }
    }
    return { width, height };
  };
  /** The edge of a relation, with the room its texts need between two layers. */
  const textEdge = (relation: Relation, between: Pick<Relation, 'from' | 'to'> = relation) => {
    const need = rooms.get(pairOf(relation))!;
    const text = relation.label ? textSize(relation.label) : { width: 0, height: 0 };
    // Only along the flow: across it, a wider edge would only spread the diagram.
    const label = across
      ? { width: Math.max(text.width, need.width - layer), height: text.height }
      : { width: text.width, height: Math.max(text.height, need.height - layer) };
    const wanted = relation.label !== undefined || label.width > 0 || label.height > 0;
    // dagre gives no place to a label without a width or a height.
    const sized = { width: Math.max(1, label.width), height: Math.max(1, label.height) };
    return edge({ ...relation, ...between }, wanted ? sized : undefined);
  };

  const packageIds = new Set(diagram.packages.map(({ id }) => id));
  const blocks: Block[] = [
    ...diagram.packages.map((p) => ({
      id: p.id,
      package: p,
      classes: diagram.classes.filter((c) => c.package === p.id),
    })),
    ...diagram.classes
      .filter((c) => c.package === undefined || !packageIds.has(c.package))
      .map((c) => ({ id: c.id, classes: [c] })),
  ];

  const classes = new Map<string, Rect>();
  const packages = new Map<string, Rect>();
  /**
   * The blocks without any given position, with the places of their classes relative to them. `room`
   * is what a block takes up: more than its size when its classes do not fit into a given one.
   */
  const free: { block: Block; size: Size; room: Size; inner: ReadonlyMap<string, Point> }[] = [];

  for (const c of diagram.classes) {
    if (c.position) classes.set(c.id, { ...c.position, ...sizes.get(c.id)! });
  }
  /** What each block with a given position takes up so far: its package and its placed classes. */
  const occupied = new Map<string, readonly Rect[]>();
  for (const { id, package: p, classes: members } of blocks) {
    const rects = members.flatMap((c) => classes.get(c.id) ?? []);
    if (rects.length > 0 || p?.position) {
      occupied.set(id, p ? [around(p, rects), ...rects] : rects);
    }
  }

  for (const block of blocks) {
    const { package: p } = block;
    const placed = block.classes.filter((c) => c.position);

    const unplaced = block.classes.filter((c) => !c.position);
    const ids = new Set(unplaced.map(({ id }) => id));
    const inner = layoutGraph(
      {
        nodes: unplaced.map(({ id }): GraphNode => ({ id, ...sizes.get(id)! })),
        edges: links.filter((r) => ids.has(r.from) && ids.has(r.to)).map((r) => textEdge(r)),
      },
      options,
    );
    // The places of the unplaced classes, from the top-left corner of their arrangement.
    const offsets = new Map(
      [...inner.nodes].map(([id, { x, y }]) => [
        id,
        { x: x - inner.bounds.x, y: y - inner.bounds.y },
      ]),
    );

    if (placed.length === 0 && !p?.position) {
      if (!p) {
        const size = sizes.get(block.id)!;
        free.push({ block, size, room: size, inner: new Map([[block.id, { x: 0, y: 0 }]]) });
        continue;
      }
      // Into the room of a given size; if that is too small, as without a size.
      const packed =
        p.size && fit({ x: 0, y: 0, ...p.size }, unplaced, sizes, [], inner.nodes, roomBetween);
      const places: ReadonlyMap<string, Point> =
        packed ??
        new Map(
          [...offsets].map(([id, at]) => [id, add(at, { x: PACKAGE_PADDING, y: PACKAGE_HEAD })]),
        );
      const needed = {
        width: inner.bounds.width + 2 * PACKAGE_PADDING,
        height: inner.bounds.height + PACKAGE_HEAD + PACKAGE_PADDING,
      };
      const size = p.size ?? {
        width: Math.max(MIN_PACKAGE.width, needed.width),
        height: Math.max(MIN_PACKAGE.height, needed.height),
      };
      const room = packed
        ? size
        : {
            width: Math.max(size.width, needed.width),
            height: Math.max(size.height, needed.height),
          };
      free.push({ block, size, room, inner: places });
      continue;
    }

    const fixed = placed.map((c) => classes.get(c.id)!);
    const others = [...occupied].flatMap(([id, rects]) => (id === block.id ? [] : rects));
    // Into the free room of a given size, outside other packages if possible, else only clear of
    // the classes; if that is too small, as without a size.
    const ownerOf = new Map([...classes].map(([id, rect]) => [rect, id]));
    const room = (taken: readonly Rect[]) =>
      p?.size &&
      fit(
        around(p, fixed),
        unplaced,
        sizes,
        taken.map((rect) => ({ rect, id: ownerOf.get(rect) })),
        inner.nodes,
        roomBetween,
      );
    const packed = room([...fixed, ...others]) ?? room([...classes.values()]);
    if (packed) {
      for (const [id, rect] of packed) classes.set(id, rect);
    } else {
      const at = (start: Point) =>
        new Map(
          [...offsets].map(([id, offset]) => [id, { ...add(start, offset), ...sizes.get(id)! }]),
        );
      const need = roomBetween(
        unplaced.map(({ id }) => id),
        placed.map(({ id }) => id),
      );
      const gaps = { width: Math.max(gap, need.width), height: Math.max(gap, need.height) };
      for (const [id, rect] of freePlace(p, fixed, others, gaps, at)) classes.set(id, rect);
    }
    const members = block.classes.map((c) => classes.get(c.id)!);
    if (p) packages.set(p.id, around(p, members));
    occupied.set(block.id, p ? [packages.get(p.id)!, ...members] : members);
  }

  const blockOf = new Map(blocks.flatMap((b) => b.classes.map((c) => [c.id, b.id] as const)));
  const freeIds = new Set(free.map(({ block }) => block.id));
  const outer = layoutGraph(
    {
      nodes: free.map(({ block, room }) => ({ id: block.id, ...room })),
      edges: links.flatMap((r) => {
        const from = blockOf.get(r.from)!;
        const to = blockOf.get(r.to)!;
        return from !== to && freeIds.has(from) && freeIds.has(to)
          ? [textEdge(r, { from, to })]
          : [];
      }),
    },
    options,
  );
  const taken = [...classes.values(), ...packages.values()];
  const beside = Math.max(
    gap,
    roomBetween(
      [...classes.keys()],
      free.flatMap(({ block }) => block.classes.map(({ id }) => id)),
    ).width,
  );
  const origin =
    taken.length > 0 ? { x: right(union(taken)) + beside, y: union(taken).y } : { x: 0, y: 0 };
  for (const { block, size, inner } of free) {
    const at = outer.nodes.get(block.id)!;
    const corner = add(origin, { x: at.x - outer.bounds.x, y: at.y - outer.bounds.y });
    if (block.package) {
      packages.set(block.id, { ...corner, ...size });
      for (const [id, offset] of inner) {
        classes.set(id, { ...add(corner, offset), ...sizes.get(id)! });
      }
    } else {
      classes.set(block.id, { ...corner, ...size });
    }
  }

  for (const [id, rect] of classes) classes.set(id, rounded(rect));
  for (const [id, rect] of packages) packages.set(id, rounded(rect));
  const routes = routesOf(diagram.relations, classes);

  // In the order of the diagram, whatever was placed first.
  const elements = new Map<string, Rect>();
  for (const { id } of diagram.packages) elements.set(id, packages.get(id)!);
  for (const { id } of diagram.classes) elements.set(id, classes.get(id)!);
  for (const [id, points] of routes) {
    elements.set(id, union(points.map((point) => ({ ...point, width: 0, height: 0 }))));
  }
  return { bounds: union([...elements.values()]), elements, routes };
}

/**
 * The places for the unplaced classes of a block with a given position: beside its placed classes
 * (or at the corner of its placed package), else below them, where neither they nor the grown
 * package cover anything of another block. If both are taken, below everything that has a place.
 */
function freePlace(
  p: Package | undefined,
  fixed: readonly Rect[],
  others: readonly Rect[],
  gap: Size,
  at: (start: Point) => Map<string, Rect>,
): Map<string, Rect> {
  const box = union(fixed);
  const [beside, ...rest] =
    fixed.length > 0
      ? [
          { x: right(box) + gap.width, y: box.y },
          { x: box.x, y: bottom(box) + gap.height },
        ]
      : [add(p!.position!, { x: PACKAGE_PADDING, y: PACKAGE_HEAD })];
  // What the package covers anyway is no reason to move.
  const before = p && around(p, fixed);
  const apart = before ? others.filter((other) => !overlaps(before, other)) : others;
  for (const start of [beside!, ...rest]) {
    const places = at(start);
    const rects = [...places.values()];
    const grown = p && around(p, [...fixed, ...rects]);
    if (
      !rects.some((rect) => others.some((other) => overlaps(rect, other))) &&
      !(grown && apart.some((other) => overlaps(grown, other)))
    ) {
      return places;
    }
  }
  // The head of a package without a position reaches above its classes.
  return at({
    x: (rest[0] ?? beside!).x,
    y: bottom(union([...others, ...fixed])) + gap.height + PACKAGE_HEAD,
  });
}

/** What is already there; `id` when it is the card of a class. */
interface Taken {
  readonly rect: Rect;
  readonly id?: string;
}

type RoomBetween = (some: readonly string[], others: readonly string[]) => Size;

/**
 * Places the classes into the room of the box of a package that `blocked` leaves free: as dagre
 * arranged them when that fits as a whole, else one after the other; `undefined` when they do not
 * fit either way.
 */
function fit(
  box: Rect,
  classes: readonly Class[],
  sizes: ReadonlyMap<string, Size>,
  blocked: readonly Taken[],
  arranged: ReadonlyMap<string, Rect>,
  roomBetween: RoomBetween,
): Map<string, Rect> | undefined {
  if (classes.length > 1) {
    const whole = union([...arranged.values()]);
    const all = { size: whole, ids: [...arranged.keys()] };
    const found = pack(box, new Map([['whole', all]]), blocked, roomBetween)?.get('whole');
    if (found) {
      const shift = { x: found.x - whole.x, y: found.y - whole.y };
      return new Map([...arranged].map(([id, rect]) => [id, { ...rect, ...add(rect, shift) }]));
    }
  }
  const each = new Map(classes.map(({ id }) => [id, { size: sizes.get(id)!, ids: [id] }]));
  return pack(box, each, blocked, roomBetween);
}

/**
 * Places the pieces one after the other into the highest and then leftmost room of the box of a
 * package that `blocked` leaves free; `undefined` when one of them does not fit. A piece is one or
 * more classes; it keeps the padding of a package from the others, or the room their texts need.
 */
function pack(
  box: Rect,
  pieces: ReadonlyMap<string, { readonly size: Size; readonly ids: readonly string[] }>,
  blocked: readonly Taken[],
  roomBetween: RoomBetween,
): Map<string, Rect> | undefined {
  const taken: Taken[] = [...blocked];
  const result = new Map<string, Rect>();
  const left = box.x + PACKAGE_PADDING;
  for (const [key, { size, ids }] of pieces) {
    const { width, height } = size;
    const apart = taken.map(({ rect, id }) => {
      const need = roomBetween(ids, id === undefined ? [] : [id]);
      return {
        ...rect,
        gapX: Math.max(PACKAGE_PADDING, need.width),
        gapY: Math.max(PACKAGE_PADDING, need.height),
      };
    });
    // The top of the box, or just under something that is there.
    const tops = [box.y + PACKAGE_HEAD, ...apart.map((r) => bottom(r) + r.gapY)];
    let found: Rect | undefined;
    for (const y of tops.filter((top) => top >= box.y + PACKAGE_HEAD).sort((a, b) => a - b)) {
      if (y + height + PACKAGE_PADDING > bottom(box)) break;
      const row = apart.filter((r) => r.y < y + height + r.gapY && y < bottom(r) + r.gapY);
      let x = left;
      // Past one after the other, until none is too near.
      for (;;) {
        const near = row.find((r) => r.x < x + width + r.gapX && x < right(r) + r.gapX);
        if (!near) break;
        x = right(near) + near.gapX;
      }
      if (x + width + PACKAGE_PADDING > right(box)) continue;
      found = { x, y, width, height };
      break;
    }
    if (!found) return undefined;
    taken.push({ rect: found, id: ids.length === 1 ? ids[0] : undefined });
    result.set(key, found);
  }
  return result;
}

/**
 * The edge of a relation for dagre, which puts the source before the target. A parent comes before
 * its subclasses and an interface before its implementations, so these two run backwards.
 */
function edge({ id, kind, from, to }: Relation, label?: Size): GraphEdge {
  const backwards = kind === 'inheritance' || kind === 'realization';
  return {
    id,
    source: backwards ? to : from,
    target: backwards ? from : to,
    ...(label ? { label } : {}),
  };
}

/** The rectangle of a package around its classes; what the package gives itself is kept. */
function around({ position, size }: Package, classes: readonly Rect[]): Rect {
  const inside = classes.length > 0 ? union(classes) : undefined;
  const corner = position ?? {
    x: inside!.x - PACKAGE_PADDING,
    y: inside!.y - PACKAGE_HEAD,
  };
  return {
    ...corner,
    ...(size ?? {
      width: Math.max(MIN_PACKAGE.width, inside ? right(inside) + PACKAGE_PADDING - corner.x : 0),
      height: Math.max(
        MIN_PACKAGE.height,
        inside ? bottom(inside) + PACKAGE_PADDING - corner.y : 0,
      ),
    }),
  };
}

const pairOf = ({ from, to }: Pick<Relation, 'from' | 'to'>) => JSON.stringify([from, to].sort());

/** The relations between the same two classes together, whichever way they run. */
function byPair(relations: readonly Relation[]): Map<string, Relation[]> {
  const pairs = new Map<string, Relation[]>();
  for (const relation of relations) {
    const key = pairOf(relation);
    const pair = pairs.get(key);
    if (pair) pair.push(relation);
    else pairs.set(key, [relation]);
  }
  return pairs;
}

function routesOf(
  relations: readonly Relation[],
  classes: ReadonlyMap<string, Rect>,
): Map<string, readonly Point[]> {
  const known = relations.filter(({ from, to }) => classes.has(from) && classes.has(to));
  const pairs = byPair(known);

  return new Map(
    known.map((relation) => {
      const pair = pairs.get(pairOf(relation))!;
      const index = pair.indexOf(relation);
      const from = classes.get(relation.from)!;
      if (relation.from === relation.to) return [relation.id, loop(from, index)];
      const to = classes.get(relation.to)!;
      // The same side for both directions of a pair.
      const [first, second] = relation.from < relation.to ? [from, to] : [to, from];
      const a = center(first);
      const b = center(second);
      const length = Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2) || 1;
      const offset = (index - (pair.length - 1) / 2) * PARALLEL_GAP;
      const shift = { x: (-(b.y - a.y) / length) * offset, y: ((b.x - a.x) / length) * offset };
      const start = inside(from, add(center(from), shift));
      const end = inside(to, add(center(to), shift));
      return [relation.id, [border(from, start, end), border(to, end, start)]];
    }),
  );
}

/** Out of the right side and back into the top. */
function loop({ x, y, width, height }: Rect, index: number): Point[] {
  const reach = LOOP + index * PARALLEL_GAP;
  const leave = { x: x + width, y: y + Math.round(height / 3) };
  const enter = { x: x + Math.round((width * 2) / 3), y };
  return [
    leave,
    { x: leave.x + reach, y: leave.y },
    { x: leave.x + reach, y: y - reach },
    { x: enter.x, y: y - reach },
    enter,
  ];
}

/** Where the line from a point inside the rectangle to another point leaves it. */
function border(rect: Rect, from: Point, to: Point): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const limit = (start: number, delta: number, min: number, max: number) =>
    delta > 0 ? (max - start) / delta : delta < 0 ? (min - start) / delta : Infinity;
  const t = Math.min(
    1,
    limit(from.x, dx, rect.x, right(rect)),
    limit(from.y, dy, rect.y, bottom(rect)),
  );
  return { x: Math.round(from.x + t * dx) + 0, y: Math.round(from.y + t * dy) + 0 };
}

const inside = (rect: Rect, { x, y }: Point): Point => ({
  x: Math.min(right(rect), Math.max(rect.x, x)),
  y: Math.min(bottom(rect), Math.max(rect.y, y)),
});

const center = ({ x, y, width, height }: Rect): Point => ({ x: x + width / 2, y: y + height / 2 });
const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);
const right = ({ x, width }: Rect): number => x + width;
const bottom = ({ y, height }: Rect): number => y + height;

/** `+ 0` turns `-0` into `0`. */
const rounded = ({ x, y, width, height }: Rect): Rect => ({
  x: Math.round(x) + 0,
  y: Math.round(y) + 0,
  width: Math.round(width) + 0,
  height: Math.round(height) + 0,
});

/** The smallest rectangle around all; an empty one at the origin for none. */
function union(rects: readonly Rect[]): Rect {
  if (rects.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let [left, top, far, low] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const rect of rects) {
    left = Math.min(left, rect.x);
    top = Math.min(top, rect.y);
    far = Math.max(far, right(rect));
    low = Math.max(low, bottom(rect));
  }
  return { x: left, y: top, width: far - left, height: low - top };
}
