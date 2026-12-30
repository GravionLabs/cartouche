import {
  ancestorsOf,
  type Nesting,
  nestingOf,
  overlaps,
  placesBeside,
} from '@gravionlabs/cartouche-format';
import { nextPlaces } from '../next-place';
// What the gestures on the canvas do to a class diagram; each is one call of `DocumentStore.apply`.
import type { Direction, Point, Rect, Spacing } from '@gravionlabs/cartouche-format';
import {
  addAttribute,
  addBend,
  addClass,
  addMethod,
  addPackage,
  addRelation,
  addValue,
  allowedPackageParents,
  type Attribute,
  changeAttribute,
  changeClass,
  changeMethod,
  changePackage,
  changeRelation,
  changeValue,
  type ClassDiagram,
  formatAttribute,
  formatMethod,
  layoutClassDiagram,
  type Method,
  moveBendsAlong,
  moveClass,
  type Package,
  PACKAGE_HEAD,
  PACKAGE_PADDING,
  parseMemberLine,
  removeAttribute,
  removeClass,
  removeMethod,
  removePackage,
  removeRelation,
  removeValue,
  setClassPackage,
  type RelationKind,
} from '@gravionlabs/cartouche-uml';
import type {
  CanvasBends,
  CanvasDrag,
  CanvasLink,
  CanvasMove,
  CanvasRelink,
} from '../../canvas/canvas-model';
import {
  changingParentOf,
  dropTargetOf,
  markedTarget,
  type NestedKind,
  parentChangeTextOf,
} from '../nested-changes';

/** A package or a class, with the package it lies in as its parent. */
export interface PackageMember {
  readonly id: string;
  readonly name: string;
  readonly parent?: string | undefined;
  readonly isPackage: boolean;
  readonly position?: Point;
}

const membersOf = ({ packages, classes }: ClassDiagram): readonly PackageMember[] => [
  ...packages.map(({ id, name, parent, position }) => ({
    id,
    name,
    parent,
    isPackage: true,
    ...(position && { position }),
  })),
  ...classes.map(({ id, name, package: parent, position }) => ({
    id,
    name,
    parent,
    isPackage: false,
    ...(position && { position }),
  })),
];

/** The diagram with the positions the members have; the diagram itself when it has them already. */
function withPlaces(diagram: ClassDiagram, members: readonly PackageMember[]): ClassDiagram {
  const before = new Map(membersOf(diagram).map(({ id, position }) => [id, position]));
  return members.reduce((next, { id, isPackage, position }) => {
    const had = before.get(id);
    if (!position || (had?.x === position.x && had.y === position.y)) return next;
    return isPackage ? changePackage(next, id, { position }) : moveClass(next, id, position);
  }, diagram);
}

/** Moves a package or a class, with all that lies in it, by the offset. */
function shifted(diagram: ClassDiagram, id: string, by: Point): ClassDiagram {
  const members = membersOf(diagram);
  const nesting = nestingOf(members);
  return withPlaces(
    diagram,
    members.map((member) => {
      const { position } = member;
      const goes = member.id === id || ancestorsOf(nesting, member.id).includes(id);
      return goes && position
        ? { ...member, position: { x: position.x + by.x, y: position.y + by.y } }
        : member;
    }),
  );
}

/** What the shared rules of elements inside others need to know about packages and classes. */
export const PACKAGE_NESTING: NestedKind<ClassDiagram, PackageMember> = {
  elements: membersOf,
  withElements: withPlaces,
  rects: (diagram) => layoutClassDiagram(diagram).elements,
  spacing: ({ spacing }) => spacing,
  setParent: (diagram, id, parent) => putIntoPackage(diagram, id, parent),
  move: shifted,
  settled: moveBendsAlong,
  firstPlace: () => ({ x: PACKAGE_PADDING, y: PACKAGE_HEAD }),
  mayHold: (parent) => parent.isPackage,
  // No package goes into itself or into one that lies in it, also where a file has a circle.
  allowedParents: (diagram, ids) => {
    const packages = ids.filter((id) => diagram.packages.some((p) => p.id === id));
    const allowed = packages.map(
      (id) => new Set(allowedPackageParents(diagram, id).map((p) => p.id)),
    );
    return membersOf(diagram).filter((m) => m.isPackage && allowed.every((set) => set.has(m.id)));
  },
  nameOf: (member) => member.name,
};

/**
 * Where the pointer let go of a drag that takes a package along: all that is dragged goes into the
 * package there, or into none. `undefined` for a drag of classes only, which go by their middle, and
 * for a move without a pointer.
 */
function packageDrop(
  diagram: ClassDiagram,
  moves: readonly CanvasMove[],
): { readonly ids: readonly string[]; readonly parent: string | undefined } | undefined {
  const at = moves.find((move) => move.at)?.at;
  const ids = moves.map(({ id }) => id);
  if (!at || !diagram.packages.some((p) => ids.includes(p.id))) return undefined;
  return { ids, parent: dropTargetOf(PACKAGE_NESTING, diagram, ids, at) };
}

/** The package to mark while these are dragged: the one that would take them as a new parent. */
export function markedPackage(diagram: ClassDiagram, drag: CanvasDrag): string | undefined {
  return diagram.packages.some((p) => drag.ids.includes(p.id))
    ? markedTarget(PACKAGE_NESTING, diagram, drag)
    : undefined;
}

/** What a screen reader is told about a drag that changes the package of packages. */
export function packageDropText(
  diagram: ClassDiagram,
  moves: readonly CanvasMove[],
): string | undefined {
  const drop = packageDrop(diagram, moves);
  return drop && parentChangeTextOf(PACKAGE_NESTING, diagram, drop.ids, drop.parent);
}

/** Puts a package or a class into the package, or with `undefined` into none. */
export function putIntoPackage(
  diagram: ClassDiagram,
  id: string,
  parent: string | undefined,
): ClassDiagram {
  return diagram.packages.some((p) => p.id === id)
    ? changePackage(diagram, id, { parent })
    : setClassPackage(diagram, id, parent);
}

/**
 * Stores where classes and packages were moved to. After a drag of classes, each belongs to the
 * package its middle lies in, the innermost of them, or to none. A drag that takes a package along
 * puts all that is dragged into the package under the pointer, or into none. What lies in a moved
 * package, however deep, stays in it. A move without a pointer leaves a package where it is in, which
 * grows with it.
 *
 * The automatic layout would arrange the rest anew around what has a position, so the first move
 * also stores where everything else is.
 */
export function moveElements(diagram: ClassDiagram, moves: readonly CanvasMove[]): ClassDiagram {
  const { elements } = layoutClassDiagram(diagram);
  const nesting = nestingOf(diagram.packages);
  const moved = [...moves, ...carried(diagram, nesting, elements, moves)].filter(
    ({ id, position }) => {
      const rect = elements.get(id);
      return rect && (Math.round(position.x) !== rect.x || Math.round(position.y) !== rect.y);
    },
  );
  if (moved.length === 0) return diagram;
  const movedIds = new Set(moved.map(({ id }) => id));
  const drop = packageDrop(diagram, moves);

  let next = pinned(diagram, elements);
  for (const { id, position } of moved) {
    const p = diagram.packages.find((candidate) => candidate.id === id);
    if (p) {
      // By as much as it moved: it may be drawn beyond its own corner, around what lies in it.
      const from = elements.get(id)!;
      const own = p.position ?? from;
      const to = { x: own.x + position.x - from.x, y: own.y + position.y - from.y };
      next = changePackage(next, id, { position: to });
      continue;
    }
    const c = diagram.classes.find((candidate) => candidate.id === id);
    if (!c) continue;
    next = moveClass(next, id, position);
    if (drop) continue;
    if (packagesAround(nesting, c.package).some((around) => movedIds.has(around))) continue;
    const { width, height } = elements.get(id)!;
    const middle = { x: position.x + width / 2, y: position.y + height / 2 };
    const holds = (packageId: string) => contains(elements.get(packageId)!, middle);
    const holding = diagram.packages.filter((p) => !movedIds.has(p.id) && holds(p.id));
    /** The innermost of the packages at this place, of those in `within` if it is given. */
    const innermost = (within?: string) =>
      holding
        .filter((p) => within === undefined || packagesAround(nesting, p.id).includes(within))
        .find((p) => !holding.some((q) => ancestorsOf(nesting, q.id).includes(p.id)))?.id;
    const known = diagram.packages.some((p) => p.id === c.package);
    // It stays in its package, or goes into one inside that, also where another one covers it.
    const target = innermost(known && holds(c.package!) ? c.package : undefined);
    if (target === c.package) continue;
    // A reference to a package that does not exist is only replaced, never silently removed.
    if (target !== undefined || known) next = setClassPackage(next, id, target);
  }
  if (drop) {
    for (const id of changingParentOf(PACKAGE_NESTING, diagram, drop.ids, drop.parent)) {
      next = putIntoPackage(next, id, drop.parent);
    }
  }
  // Once for all that moved, as only then both ends of a relation show how far they went.
  return moveBendsAlong(diagram, next);
}

/** The package, if any, and those around it, the nearest first. */
const packagesAround = (nesting: Nesting, id: string | undefined): readonly string[] =>
  id === undefined ? [] : [id, ...ancestorsOf(nesting, id)];

/**
 * What lies in a moved package, however deep, and is not among the moves, moved as far as that
 * package: f-flow reports only the package for a move with the keyboard.
 */
function carried(
  diagram: ClassDiagram,
  nesting: Nesting,
  elements: ReadonlyMap<string, Rect>,
  moves: readonly CanvasMove[],
): CanvasMove[] {
  const targets = new Map(moves.map(({ id, position }) => [id, position]));
  const known = new Set(diagram.packages.map(({ id }) => id));
  const inside = [
    ...diagram.packages.map(({ id }) => ({ id, around: ancestorsOf(nesting, id) })),
    ...diagram.classes.map((c) => ({ id: c.id, around: packagesAround(nesting, c.package) })),
  ];
  return inside.flatMap(({ id, around }) => {
    const holder = around.find((packageId) => known.has(packageId) && targets.has(packageId));
    if (holder === undefined || targets.has(id)) return [];
    const target = targets.get(holder)!;
    const from = elements.get(holder)!;
    const { x, y } = elements.get(id)!;
    return [{ id, position: { x: x + target.x - from.x, y: y + target.y - from.y } }];
  });
}

/**
 * Removes the relations, the classes with their relations, and the packages; what lies in a removed
 * package stays, in the package around it.
 */
export function removeElements(diagram: ClassDiagram, ids: readonly string[]): ClassDiagram {
  return ids.reduce(
    (next, id) => removeRelation(removePackage(removeClass(next, id), id), id),
    diagram,
  );
}

/** A relation of the kind from the source to the target of a drawn line. */
export function relate(
  diagram: ClassDiagram,
  { sourceId, targetId }: CanvasLink,
  kind: RelationKind,
): { diagram: ClassDiagram; id?: string } {
  const next = addRelation(diagram, { kind, from: sourceId, to: targetId });
  return next === diagram ? { diagram } : { diagram: next, id: next.relations.at(-1)?.id };
}

/** A relation whose end was dragged to another class. */
export function moveRelation(
  diagram: ClassDiagram,
  { id, sourceId, targetId }: CanvasRelink,
): ClassDiagram {
  return changeRelation(diagram, id, { from: sourceId, to: targetId });
}

/** Choosing what holds already is no change. */
export function setDirection(diagram: ClassDiagram, direction: Direction): ClassDiagram {
  return direction === (diagram.direction ?? 'top-bottom') ? diagram : { ...diagram, direction };
}

/** `normal` is stored as no value. */
export function setSpacing(diagram: ClassDiagram, spacing: Spacing): ClassDiagram {
  if (spacing === (diagram.spacing ?? 'normal')) return diagram;
  return spacing === 'normal' ? without(diagram, 'spacing') : { ...diagram, spacing };
}

/** Whether a class or package has a given position or size, or a relation has bends. */
export function isArranged({ packages, classes, relations }: ClassDiagram): boolean {
  return (
    packages.some((p) => p.position || p.size) ||
    classes.some((c) => c.position) ||
    relations.some((r) => r.bends)
  );
}

function without<T extends object, K extends keyof T>(value: T, ...keys: K[]): Omit<T, K> {
  const rest = { ...value };
  for (const key of keys) delete rest[key];
  return rest;
}

/** A first class, or another one, with a name no class has. */
export function addNewClass(diagram: ClassDiagram): { diagram: ClassDiagram; id?: string } {
  const next = addClass(diagram, { name: freeName('Class', diagram.classes) });
  return { diagram: next, id: next.classes.at(-1)?.id };
}

/**
 * A new class beside another one and in its package: to the right, else below, left or above,
 * placed as {@link seated} says. Like a move, it first stores where everything is, so that nothing
 * else is arranged anew.
 */
export function addClassBeside(
  diagram: ClassDiagram,
  beside: string,
): { diagram: ClassDiagram; id?: string } {
  const source = diagram.classes.find((c) => c.id === beside);
  if (!source) return { diagram };
  const { elements } = layoutClassDiagram(diagram);
  const within = diagram.packages.find((p) => p.id === source.package);
  const added = addClass(pinned(diagram, elements), {
    name: freeName('Class', diagram.classes),
    package: within?.id,
  });
  const id = added.classes.at(-1)!.id;
  const size = layoutClassDiagram(added).elements.get(id)!;

  // Beside the class itself, else beside the nearest one of its package.
  const from = elements.get(beside)!;
  const distance = (r: Rect) => Math.hypot(r.x - from.x, r.y - from.y);
  const anchors = diagram.classes
    .filter((c) => c.id === beside || (within && c.package === within.id))
    .map((c) => elements.get(c.id)!)
    .sort((a, b) => distance(a) - distance(b));
  const next = seated(diagram, elements, within, added, id, (others) =>
    anchors.flatMap((anchor) => placesBeside(anchor, size, others)),
  );
  return { diagram: next, id };
}

/**
 * A new class where a line was let go, with a relation of the kind to it: in the package at that
 * place, its middle there or as near as {@link seated} allows, on the grid with a `gap`. Like a
 * move, it first stores where everything is. Nothing changes when the relation cannot be made.
 */
export function addClassAt(
  diagram: ClassDiagram,
  {
    sourceId,
    at,
    kind,
    gap,
  }: {
    readonly sourceId: string;
    readonly at: Point;
    readonly kind: RelationKind;
    readonly gap?: number;
  },
): { diagram: ClassDiagram; id?: string } {
  const { elements } = layoutClassDiagram(diagram);
  const free = addClass(pinned(diagram, elements), {
    name: freeName('Class', diagram.classes),
  });
  const id = free.classes.at(-1)!.id;
  // The packages as they are drawn now, without the new class.
  const drawn = { ...PACKAGE_NESTING, rects: () => elements };
  const target = dropTargetOf(drawn, free, [id], at);
  const within = diagram.packages.find((p) => p.id === target);
  const added = setClassPackage(free, id, target);
  const related = relate(added, { sourceId, targetId: id }, kind);
  if (related.id === undefined) return { diagram };
  const size = layoutClassDiagram(related.diagram).elements.get(id)!;
  const next = seated(diagram, elements, within, related.diagram, id, (others) => {
    const places = nextPlaces(size, at, others, undefined, gap).map((p) => ({ ...size, ...p }));
    // The last place is that under the pointer, whatever lies there; it only counts when alone.
    const clear = places.filter((place) => !others.some((other) => overlaps(place, other)));
    return clear.length > 0 ? clear : places;
  });
  return { diagram: next, id };
}

/**
 * Puts the new class `id` of `added` at the first of the places where no package around it grows
 * over anything else; `places` gets what is not to be covered, `diagram` and `elements` are as
 * before. A package with a given size is only enlarged when no such place is left inside.
 */
function seated(
  diagram: ClassDiagram,
  elements: ReadonlyMap<string, Rect>,
  within: Package | undefined,
  added: ClassDiagram,
  id: string,
  places: (others: readonly Rect[]) => readonly Rect[],
): ClassDiagram {
  const box = within && elements.get(within.id)!;
  const nesting = nestingOf(diagram.packages);
  const outer = within ? ancestorsOf(nesting, within.id) : [];
  const nested = outer.length > 0 || (within !== undefined && nesting.childrenOf.has(within.id));
  const others = [...diagram.classes, ...diagram.packages]
    .filter((element) => element.id !== within?.id && !outer.includes(element.id))
    .map((element) => elements.get(element.id)!);
  // What the package covers already is no reason to look further.
  const foreign = box ? others.filter((other) => !overlaps(box, other)) : [];
  const candidates = places(others).map((rect) => ({
    rect,
    grown: box && (nested ? enclose(box, rect) : grow(box, rect, within!.size !== undefined)),
  }));
  /** Whether a package around the grown one would then cover something it was clear of. */
  const outerCovers = (grown: Rect): boolean => {
    let inside = grown;
    return outer.some((outerId) => {
      const old = elements.get(outerId)!;
      inside = enclose(old, inside);
      return others.some((other) => overlaps(inside, other) && !overlaps(old, other));
    });
  };
  const free = candidates.filter(
    ({ grown }) =>
      !grown || !(foreign.some((other) => overlaps(grown, other)) || outerCovers(grown)),
  );
  const { rect, grown } =
    (within?.size && free.find((place) => place.grown === box)) || free[0] || candidates[0]!;

  const next = moveClass(added, id, { x: rect.x, y: rect.y });
  if (!grown || grown === box) return next;
  const { x, y, width, height } = grown;
  const moved = x !== box!.x || y !== box!.y;
  return changePackage(next, within!.id, {
    ...(moved ? { position: { x, y } } : {}),
    // A package without a size follows its classes by itself.
    ...(within!.size ? { size: { width, height } } : {}),
  });
}

/**
 * The box of a package that also holds a class: the same object when nothing changes. A package
 * with a given size only changes for a class that sticks out of it; one without always keeps room
 * right of and below its classes.
 */
function grow(box: Rect, rect: Rect, sized: boolean): Rect {
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;
  const x = rect.x < box.x ? rect.x - PACKAGE_PADDING : box.x;
  const y = rect.y < box.y + PACKAGE_HEAD ? rect.y - PACKAGE_HEAD : box.y;
  const far =
    !sized || right > box.x + box.width
      ? Math.max(box.x + box.width, right + PACKAGE_PADDING)
      : box.x + box.width;
  const low =
    !sized || bottom > box.y + box.height
      ? Math.max(box.y + box.height, bottom + PACKAGE_PADDING)
      : box.y + box.height;
  const grown = { x, y, width: far - x, height: low - y };
  const same =
    x === box.x && y === box.y && grown.width === box.width && grown.height === box.height;
  return same ? box : grown;
}

/** As {@link grow}, for a package in or around another: it keeps room on every side. */
function enclose(box: Rect, rect: Rect): Rect {
  const x = Math.min(box.x, rect.x - PACKAGE_PADDING);
  const y = Math.min(box.y, rect.y - PACKAGE_HEAD);
  const far = Math.max(box.x + box.width, rect.x + rect.width + PACKAGE_PADDING);
  const low = Math.max(box.y + box.height, rect.y + rect.height + PACKAGE_PADDING);
  const same =
    x === box.x && y === box.y && far === box.x + box.width && low === box.y + box.height;
  return same ? box : { x, y, width: far - x, height: low - y };
}

/** A class moved by a distance, as if dragged there. */
export function nudgeClass(diagram: ClassDiagram, id: string, by: Point): ClassDiagram {
  if (!diagram.classes.some((c) => c.id === id)) return diagram;
  const { x, y } = layoutClassDiagram(diagram).elements.get(id)!;
  return moveElements(diagram, [{ id, position: { x: x + by.x, y: y + by.y } }]);
}

/** The relation with these bends. The first one also stores where the classes are drawn. */
export function changeBends(diagram: ClassDiagram, { id, bends }: CanvasBends): ClassDiagram {
  const relation = diagram.relations.find((r) => r.id === id);
  if (!relation || relation.from === relation.to) return diagram;
  const [first] = bends;
  const placed = first && !relation.bends?.length ? addBend(diagram, id, 0, first) : diagram;
  return changeRelation(placed, id, { bends });
}

/** An empty package with a name no package has. */
export function addNewPackage(diagram: ClassDiagram): { diagram: ClassDiagram; id?: string } {
  const next = addPackage(diagram, { name: freeName('Package', diagram.packages) });
  return { diagram: next, id: next.packages.at(-1)?.id };
}

/** The base, or else the base with the first number no element has. */
function freeName(base: string, elements: readonly { readonly name: string }[]): string {
  const names = new Set(elements.map((element) => element.name));
  let name = base;
  for (let n = 2; names.has(name); n++) name = `${base}${n}`;
  return name;
}

/** A class or a package under another name; nothing changes for an empty one. */
export function renameElement(diagram: ClassDiagram, id: string, name: string): ClassDiagram {
  const trimmed = name.trim();
  return changePackage(changeClass(diagram, id, { name: trimmed }), id, { name: trimmed });
}

/**
 * The relation under another label, without the space around it; an empty one removes it. The label
 * as it is changes nothing.
 */
export function changeLabel(diagram: ClassDiagram, id: string, label: string): ClassDiagram {
  const relation = diagram.relations.find((r) => r.id === id);
  if (!relation || label === (relation.label ?? '')) return diagram;
  return changeRelation(diagram, id, { label: label.trim() });
}

function pinned(diagram: ClassDiagram, elements: ReadonlyMap<string, Rect>): ClassDiagram {
  const at = ({ id }: { readonly id: string }): Point => {
    const { x, y } = elements.get(id)!;
    return { x, y };
  };
  let next = diagram;
  for (const p of diagram.packages) {
    if (!p.position) next = changePackage(next, p.id, { position: at(p) });
  }
  for (const c of diagram.classes) {
    if (!c.position) next = moveClass(next, c.id, at(c));
  }
  return next;
}

const contains = ({ x, y, width, height }: Rect, point: Point): boolean =>
  point.x >= x && point.x <= x + width && point.y >= y && point.y <= y + height;

type MemberList = 'attributes' | 'methods';

/** A changed model, or why the typed line cannot be read. */
export type LineChange = { readonly diagram: ClassDiagram } | { readonly error: string };

/**
 * A member changed from its line; it moves to the other list when the line says so. Nothing changes
 * for a member that is no longer at this place.
 */
export function changeMember(
  diagram: ClassDiagram,
  classId: string,
  list: MemberList,
  index: number,
  member: Attribute | Method,
  line: string,
): LineChange {
  if (diagram.classes.find((c) => c.id === classId)?.[list][index] !== member) return { diagram };
  const read = parseMemberLine(line);
  if ('error' in read) return read;
  // A mark the line no longer has goes: the changes are merged into the member.
  const unmarked = { static: undefined, abstract: undefined };
  if ('method' in read) {
    return {
      diagram:
        list === 'methods'
          ? changeMethod(diagram, classId, index, { ...unmarked, ...read.method })
          : addMethod(removeAttribute(diagram, classId, index), classId, read.method),
    };
  }
  return {
    diagram:
      list === 'attributes'
        ? changeAttribute(diagram, classId, index, { static: undefined, ...read.attribute })
        : addAttribute(removeMethod(diagram, classId, index), classId, read.attribute),
  };
}

/** A line of the card of a class other than its name, and what it said when it was taken. */
export type CardLine = { readonly classId: string; readonly index: number } & (
  | { readonly part: 'stereotype' | 'values' | 'notes'; readonly original: string }
  | { readonly part: MemberList; readonly original: Attribute | Method }
);

/** The text of a line as it is edited: a member as a whole, everything else plain. */
export function lineText(line: CardLine): string {
  const text =
    line.part === 'attributes'
      ? formatAttribute(line.original as Attribute)
      : line.part === 'methods'
        ? formatMethod(line.original as Method)
        : (line.original as string);
  // As a text field gives it back.
  return text.replace(/\r\n?/g, '\n');
}

/**
 * A line of a card with another text; an empty one removes the line. Nothing changes for the text it
 * has already, or for a line that is no longer there.
 */
export function changeLine(diagram: ClassDiagram, line: CardLine, text: string): LineChange {
  const { classId, index } = line;
  const c = diagram.classes.find((candidate) => candidate.id === classId);
  const current = line.part === 'stereotype' ? c?.stereotype : c?.[line.part]?.[index];
  if (!c || current !== line.original || text === lineText(line)) return { diagram };
  const trimmed = text.trim();
  switch (line.part) {
    case 'attributes':
    case 'methods': {
      if (trimmed) return changeMember(diagram, classId, line.part, index, line.original, trimmed);
      const remove = line.part === 'attributes' ? removeAttribute : removeMethod;
      return { diagram: remove(diagram, classId, index) };
    }
    case 'stereotype':
      return { diagram: changeClass(diagram, classId, { stereotype: trimmed }) };
    case 'values':
      return {
        diagram: trimmed
          ? changeValue(diagram, classId, index, trimmed)
          : removeValue(diagram, classId, index),
      };
    case 'notes': {
      const notes = c.notes!.map((note, i) => (i === index ? trimmed : note));
      return { diagram: changeClass(diagram, classId, { notes }) };
    }
  }
}

/** A changed model and the part the line went to, or why the typed line cannot be read. */
export type AddedLine =
  | { readonly diagram: ClassDiagram; readonly part: CardLine['part']; readonly name: string }
  | { readonly error: string };

/**
 * A new line at the end of a part of a class. In a part for members the line says which list it
 * goes to; an empty one adds nothing.
 */
export function addLine(
  diagram: ClassDiagram,
  classId: string,
  part: CardLine['part'],
  text: string,
): AddedLine {
  const trimmed = text.trim();
  if (!trimmed) return { diagram, part, name: '' };
  switch (part) {
    case 'attributes':
    case 'methods': {
      const read = parseMemberLine(trimmed);
      if ('error' in read) return read;
      return 'method' in read
        ? {
            diagram: addMethod(diagram, classId, read.method),
            part: 'methods',
            name: read.method.name,
          }
        : {
            diagram: addAttribute(diagram, classId, read.attribute),
            part: 'attributes',
            name: read.attribute.name,
          };
    }
    case 'stereotype':
      return {
        diagram: changeClass(diagram, classId, { stereotype: trimmed }),
        part,
        name: trimmed,
      };
    case 'values':
      return { diagram: addValue(diagram, classId, trimmed), part, name: trimmed };
    case 'notes': {
      const notes = diagram.classes.find((c) => c.id === classId)?.notes ?? [];
      return {
        diagram: changeClass(diagram, classId, { notes: [...notes, trimmed] }),
        part,
        name: '',
      };
    }
  }
}
