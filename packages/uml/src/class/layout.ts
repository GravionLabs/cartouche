import {
  byPair,
  layoutAnnotations,
  pairOf,
  straightRoutes,
  textSize,
} from '@gravionlabs/cartouche-drawing';
import {
  ancestorsOf,
  type Annotation,
  type DiagramLayout,
  type GraphEdge,
  type Nesting,
  type Point,
  type Rect,
  SPACING_GAPS,
  type Size,
  isHorizontal,
  layoutGraph,
  nestingOf,
} from '@gravionlabs/cartouche-format';
import type { ClassDiagram, Package, Relation } from './model';
import { drawClassRelations } from './relations';
import { textRoom } from './room';
import { classSize } from './size';

/** Room between the border of a package and what lies in it; at the top also for its name. */
export const PACKAGE_PADDING = 24;
export const PACKAGE_HEAD = 32;
const MIN_PACKAGE: Size = { width: 200, height: 120 };

export interface ClassDiagramLayout extends DiagramLayout {
  /**
   * The line of each relation by its id, from the border of `from` over its bends to the border of
   * `to`, not yet at right angles. A relation to an unknown class has none.
   */
  readonly routes: ReadonlyMap<string, readonly Point[]>;
}

/** The packages as they are drawn: one that lies in another comes after it, so that it is on top. */
export function outerPackagesFirst({ packages }: ClassDiagram): readonly Package[] {
  const nesting = nestingOf(packages);
  const depth = new Map(packages.map(({ id }) => [id, ancestorsOf(nesting, id).length]));
  return [...packages].sort((a, b) => depth.get(a.id)! - depth.get(b.id)!);
}

/** A class, or a package with all that lies in it: one node of the graph of the level around it. */
interface Block {
  readonly id: string;
  /** Not for a class. */
  readonly package?: Package;
  /** Whether the package grows with what lies in it, as of {@link growsWithContent}. */
  readonly grows: boolean;
  /** The packages and classes right in the package. */
  readonly members: readonly Block[];
  /** The ids of all classes in it, however deep; that of a class itself. */
  readonly classes: readonly string[];
}

/** A package without any given position, neither its own nor in it. */
interface Free {
  readonly size: Size;
  /** What it takes up: more than its size when its classes do not fit into a given one. */
  readonly room: Size;
  /** The places of its members by their ids, relative to its corner. */
  readonly places: ReadonlyMap<string, Point>;
}

/** What a block with a given position takes up. */
interface Occupied {
  /** The border of the package; none for a class. */
  readonly box?: Rect;
  /** The placed classes right in it. */
  readonly cards: readonly Rect[];
}

/**
 * Whether a given size of a package is only its smallest one: of a package that lies in another or
 * holds one. Any other keeps its size and corner, also when its classes stick out of it.
 */
export const growsWithContent = ({ parentOf, childrenOf }: Nesting, id: string): boolean =>
  parentOf.has(id) || childrenOf.has(id);

/**
 * Places every class, package and relation. Given positions and sizes are kept; the same diagram
 * gives the same layout, in whole pixels.
 *
 * It works from the inside out, so that packages do not overlap: what lies in a package is placed
 * first, then the package is one block among the others around it. What has a given position stays; what
 * is placed automatically goes to the right of it, or into the free room of a package whose size is
 * given. Inside a package with given positions it goes below instead, if to the right something of
 * another package or without one is in the way.
 *
 * A package that lies in another or holds one encloses all that lies in it: it grows on every side,
 * over its given size and corner. A package with an unknown parent, or in a circle, lies in none.
 *
 * Between two related classes it leaves room for the labels and multiplicities of their relations.
 *
 * Notes and frames come last and move nothing: they follow from the places of all the others.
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

  const nesting = nestingOf(diagram.packages);
  const { roots, holderOf } = blocksOf(diagram, nesting);
  // The inner packages before the outer ones.
  const packageBlocks = roots.flatMap(packagesIn);

  const classes = new Map<string, Rect>();
  const packages = new Map<string, Rect>();
  const free = new Map<Block, Free>();
  const rectOf = (block: Block) => (block.package ? packages : classes).get(block.id);
  const roomOf = (block: Block): Size => free.get(block)?.room ?? sizes.get(block.id)!;
  /** Gives a block without a position its place, and with it all that lies in it. */
  const put = (block: Block, { x, y }: Point): void => {
    const inside = free.get(block);
    if (!inside) {
      classes.set(block.id, { x, y, ...sizes.get(block.id)! });
      return;
    }
    packages.set(block.id, { x, y, ...inside.size });
    for (const member of block.members) put(member, add({ x, y }, inside.places.get(member.id)!));
  };
  /** The blocks of one level in layers, by the relations between them. */
  const arrange = (level: readonly Block[]) => {
    const blockOf = new Map(level.flatMap(({ id, classes: ids }) => ids.map((c) => [c, id])));
    return layoutGraph(
      {
        nodes: level.map((block) => ({ id: block.id, ...roomOf(block) })),
        edges: links.flatMap((r) => {
          const from = blockOf.get(r.from);
          const to = blockOf.get(r.to);
          return from !== undefined && to !== undefined && from !== to
            ? [textEdge(r, { from, to })]
            : [];
        }),
      },
      options,
    );
  };

  for (const c of diagram.classes) {
    if (c.position) classes.set(c.id, { ...c.position, ...sizes.get(c.id)! });
  }
  /** What each block with a given position takes up so far. */
  const occupied = new Map<Block, Occupied>();
  const cardsIn = (block: Block) =>
    block.members.flatMap((m) => (m.package ? [] : (classes.get(m.id) ?? [])));
  for (const block of packageBlocks) {
    const cards = cardsIn(block);
    const rects = [...block.members.flatMap((m) => occupied.get(m)?.box ?? []), ...cards];
    if (rects.length > 0 || block.package.position) {
      occupied.set(block, { box: around(block, rects), cards });
    }
  }
  for (const block of roots) {
    const card = block.package ? undefined : classes.get(block.id);
    if (card) occupied.set(block, { cards: [card] });
  }

  for (const block of packageBlocks) {
    const { package: p } = block;
    const placed = block.members.filter(rectOf);
    const unplaced = block.members.filter((m) => !rectOf(m));
    const inner = arrange(unplaced);
    // The places of the unplaced members, from the top-left corner of their arrangement.
    const offsets = new Map(
      [...inner.nodes].map(([id, { x, y }]) => [
        id,
        { x: x - inner.bounds.x, y: y - inner.bounds.y },
      ]),
    );

    if (placed.length === 0 && !p.position) {
      // Into the room of a given size; if that is too small, as without a size.
      const packed =
        p.size && fit({ x: 0, y: 0, ...p.size }, unplaced, roomOf, [], inner.nodes, roomBetween);
      const places: ReadonlyMap<string, Point> =
        packed ??
        new Map(
          [...offsets].map(([id, at]) => [id, add(at, { x: PACKAGE_PADDING, y: PACKAGE_HEAD })]),
        );
      const needed = {
        width: inner.bounds.width + 2 * PACKAGE_PADDING,
        height: inner.bounds.height + PACKAGE_HEAD + PACKAGE_PADDING,
      };
      const least = p.size ?? MIN_PACKAGE;
      const room = packed ? least : larger(least, needed);
      free.set(block, { size: p.size && !block.grows ? p.size : room, room, places });
      continue;
    }

    const fixed = placed.map((m) => rectOf(m)!);
    const inside = new Set<Block>(packagesIn(block));
    const outside = new Set<Block>();
    for (let at = holderOf.get(block); at; at = holderOf.get(at)) outside.add(at);
    const others = [...occupied].flatMap(([other, { box, cards }]) => {
      if (inside.has(other)) return [];
      return box && !outside.has(other) ? [box, ...cards] : cards;
    });
    // Into the free room of a given size, outside other packages if possible, else only clear of
    // the classes; if that is too small, as without a size.
    const classesOf = new Map<Rect, readonly string[]>([
      ...[...classes].map(([id, rect]) => [rect, [id]] as const),
      ...placed.map((m) => [rectOf(m)!, m.classes] as const),
    ]);
    const room = (taken: readonly Rect[]) =>
      p.size &&
      fit(
        around(block, fixed),
        unplaced,
        roomOf,
        taken.map((rect) => ({ rect, ids: classesOf.get(rect) ?? [] })),
        inner.nodes,
        roomBetween,
      );
    const packed = room([...fixed, ...others]) ?? room([...fixed, ...classes.values()]);
    let places: ReadonlyMap<string, Point> | undefined = packed;
    if (!places) {
      const at = (start: Point) =>
        new Map(unplaced.map((m) => [m.id, { ...add(start, offsets.get(m.id)!), ...roomOf(m) }]));
      const need = roomBetween(
        unplaced.flatMap((m) => m.classes),
        placed.flatMap((m) => m.classes),
      );
      const gaps = { width: Math.max(gap, need.width), height: Math.max(gap, need.height) };
      places = freePlace(block, fixed, others, gaps, at);
    }
    for (const member of unplaced) put(member, places.get(member.id)!);
    const box = around(
      block,
      block.members.map((m) => rectOf(m)!),
    );
    packages.set(p.id, box);
    occupied.set(block, { box, cards: cardsIn(block) });
  }

  const loose = roots.filter((block) => !rectOf(block));
  const outer = arrange(loose);
  const taken = [...classes.values(), ...packages.values()];
  const beside = Math.max(
    gap,
    roomBetween(
      [...classes.keys()],
      loose.flatMap((block) => block.classes),
    ).width,
  );
  const origin =
    taken.length > 0 ? { x: right(union(taken)) + beside, y: union(taken).y } : { x: 0, y: 0 };
  for (const block of loose) {
    const at = outer.nodes.get(block.id)!;
    put(block, add(origin, { x: at.x - outer.bounds.x, y: at.y - outer.bounds.y }));
  }

  for (const [id, rect] of classes) classes.set(id, rounded(rect));
  for (const [id, rect] of packages) packages.set(id, rounded(rect));
  const routes = straightRoutes(diagram.relations, classes);

  // In the order of the diagram, whatever was placed first.
  const elements = new Map<string, Rect>();
  for (const { id } of diagram.packages) elements.set(id, packages.get(id)!);
  for (const { id } of diagram.classes) elements.set(id, classes.get(id)!);
  for (const [id, points] of routes) {
    elements.set(id, union(points.map((point) => ({ ...point, width: 0, height: 0 }))));
  }
  const layout = { bounds: union([...elements.values()]), elements, routes };
  return diagram.annotations ? withAnnotations(layout, diagram, diagram.annotations) : layout;
}

/** The layout with the places of the notes and frames, which leave everything else where it is. */
function withAnnotations(
  layout: ClassDiagramLayout,
  diagram: ClassDiagram,
  annotated: readonly Annotation[],
): ClassDiagramLayout {
  const { relations, texts } = drawClassRelations(diagram, layout);
  const lines = new Map(relations.map(({ relation, points }) => [relation.id, points]));
  const boxes = new Map(layout.elements);
  // A relation as it is drawn, with its texts.
  for (const [id, points] of lines) {
    boxes.set(id, union(points.map((point) => ({ ...point, width: 0, height: 0 }))));
  }
  for (const { relationId, box } of texts) {
    boxes.set(relationId, union([boxes.get(relationId)!, box]));
  }
  const annotations = layoutAnnotations(annotated, {
    boxes,
    lines,
    taken: [
      ...diagram.classes.map(({ id }) => boxes.get(id)!),
      ...diagram.packages.map(({ id }) => ({ ...boxes.get(id)!, height: PACKAGE_HEAD })),
      ...texts.map(({ box }) => box),
    ],
  });
  const elements = new Map(layout.elements);
  for (const [id, { box }] of annotations.frames) elements.set(id, box);
  for (const [id, box] of annotations.notes) elements.set(id, box);
  return { ...layout, bounds: union([...elements.values()]), elements, annotations };
}

/** The packages and classes that lie in no package, with what lies in them; and what holds each. */
function blocksOf(
  { classes, packages }: ClassDiagram,
  nesting: Nesting<Package>,
): { roots: readonly Block[]; holderOf: ReadonlyMap<Block, Block> } {
  const packageIds = new Set(packages.map(({ id }) => id));
  const classesOf = new Map<string | undefined, Block[]>();
  for (const { id, package: within } of classes) {
    const holder = within !== undefined && packageIds.has(within) ? within : undefined;
    const block: Block = { id, grows: false, members: [], classes: [id] };
    if (classesOf.has(holder)) classesOf.get(holder)!.push(block);
    else classesOf.set(holder, [block]);
  }
  const holderOf = new Map<Block, Block>();
  const packageBlock = (p: Package): Block => {
    const members = [
      ...(nesting.childrenOf.get(p.id) ?? []).map(packageBlock),
      ...(classesOf.get(p.id) ?? []),
    ];
    const block: Block = {
      id: p.id,
      package: p,
      grows: growsWithContent(nesting, p.id),
      members,
      classes: members.flatMap((m) => m.classes),
    };
    for (const member of members) holderOf.set(member, block);
    return block;
  };
  return {
    roots: [...nesting.roots.map(packageBlock), ...(classesOf.get(undefined) ?? [])],
    holderOf,
  };
}

type PackageBlock = Block & { readonly package: Package };

/** The block itself, if it is a package, after all packages that lie in it. */
function packagesIn(block: Block): PackageBlock[] {
  if (!block.package) return [];
  return [...block.members.flatMap(packagesIn), block as PackageBlock];
}

/**
 * The places for the unplaced members of a package with a given position: beside its placed ones
 * (or at the corner of its placed package), else below them, where neither they nor the grown
 * package cover anything of another block. If both are taken, below everything that has a place.
 */
function freePlace(
  block: PackageBlock,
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
      : [add(block.package.position!, { x: PACKAGE_PADDING, y: PACKAGE_HEAD })];
  // What the package covers anyway is no reason to move.
  const before = around(block, fixed);
  const apart = others.filter((other) => !overlaps(before, other));
  for (const start of [beside!, ...rest]) {
    const places = at(start);
    const rects = [...places.values()];
    const grown = around(block, [...fixed, ...rects]);
    if (
      !rects.some((rect) => others.some((other) => overlaps(rect, other))) &&
      !apart.some((other) => overlaps(grown, other))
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

/** What is already there, with the ids of the classes it is or holds, as far as known. */
interface Taken {
  readonly rect: Rect;
  readonly ids: readonly string[];
}

type RoomBetween = (some: readonly string[], others: readonly string[]) => Size;

/**
 * Places the blocks into the room of the box of a package that `blocked` leaves free: as dagre
 * arranged them when that fits as a whole, else one after the other; `undefined` when they do not
 * fit either way.
 */
function fit(
  box: Rect,
  blocks: readonly Block[],
  roomOf: (block: Block) => Size,
  blocked: readonly Taken[],
  arranged: ReadonlyMap<string, Rect>,
  roomBetween: RoomBetween,
): Map<string, Rect> | undefined {
  if (blocks.length > 1) {
    const whole = union([...arranged.values()]);
    const all = { size: whole, ids: blocks.flatMap((block) => block.classes) };
    const found = pack(box, new Map([['whole', all]]), blocked, roomBetween)?.get('whole');
    if (found) {
      const shift = { x: found.x - whole.x, y: found.y - whole.y };
      return new Map([...arranged].map(([id, rect]) => [id, { ...rect, ...add(rect, shift) }]));
    }
  }
  const each = new Map(
    blocks.map((block) => [block.id, { size: roomOf(block), ids: block.classes }]),
  );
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
    const apart = taken.map(({ rect, ids: others }) => {
      const need = roomBetween(ids, others);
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
    taken.push({ rect: found, ids });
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

/**
 * The rectangle of a package around its members. What the package gives itself is kept; one that
 * grows then also encloses what would stick out.
 */
function around({ package: p, grows }: PackageBlock, members: readonly Rect[]): Rect {
  const { position, size } = p;
  const inside = members.length > 0 ? union(members) : undefined;
  const corner = position ?? {
    x: inside!.x - PACKAGE_PADDING,
    y: inside!.y - PACKAGE_HEAD,
  };
  const own = {
    ...corner,
    ...(size ?? {
      width: Math.max(MIN_PACKAGE.width, inside ? right(inside) + PACKAGE_PADDING - corner.x : 0),
      height: Math.max(
        MIN_PACKAGE.height,
        inside ? bottom(inside) + PACKAGE_PADDING - corner.y : 0,
      ),
    }),
  };
  if (!grows || !inside) return own;
  const needed = {
    x: inside.x - PACKAGE_PADDING,
    y: inside.y - PACKAGE_HEAD,
    width: inside.width + 2 * PACKAGE_PADDING,
    height: inside.height + PACKAGE_HEAD + PACKAGE_PADDING,
  };
  return union([own, needed]);
}

const larger = (a: Size, b: Size): Size => ({
  width: Math.max(a.width, b.width),
  height: Math.max(a.height, b.height),
});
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
