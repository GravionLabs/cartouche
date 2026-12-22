// What the gestures on the canvas do to a class diagram; each is one call of `DocumentStore.apply`.
import type { Direction, Point, Rect, Spacing } from '@gravionlabs/cartouche-format';
import {
  addAttribute,
  addClass,
  addMethod,
  addPackage,
  addRelation,
  addValue,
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
  moveClass,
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
import type { CanvasLink, CanvasMove, CanvasRelink } from '../../canvas/canvas-model';

/**
 * Stores where classes and packages were moved to. A class belongs afterwards to the package its
 * middle lies in, or to none; classes of a moved package stay in it.
 *
 * The automatic layout would arrange the rest anew around what has a position, so the first move
 * also stores where everything else is.
 */
export function moveElements(diagram: ClassDiagram, moves: readonly CanvasMove[]): ClassDiagram {
  const { elements } = layoutClassDiagram(diagram);
  const moved = [...moves, ...carried(diagram, elements, moves)].filter(({ id, position }) => {
    const rect = elements.get(id);
    return rect && (Math.round(position.x) !== rect.x || Math.round(position.y) !== rect.y);
  });
  if (moved.length === 0) return diagram;
  const movedIds = new Set(moved.map(({ id }) => id));

  let next = pinned(diagram, elements);
  for (const { id, position } of moved) {
    if (diagram.packages.some((p) => p.id === id)) {
      next = changePackage(next, id, { position });
      continue;
    }
    const c = diagram.classes.find((candidate) => candidate.id === id);
    if (!c) continue;
    next = moveClass(next, id, position);
    if (c.package !== undefined && movedIds.has(c.package)) continue;
    const { width, height } = elements.get(id)!;
    const middle = { x: position.x + width / 2, y: position.y + height / 2 };
    const holds = (packageId: string) => contains(elements.get(packageId)!, middle);
    const known = diagram.packages.some((p) => p.id === c.package);
    if (known && holds(c.package!)) continue;
    const target = diagram.packages.find((p) => !movedIds.has(p.id) && holds(p.id))?.id;
    // A reference to a package that does not exist is only replaced, never silently removed.
    if (target !== undefined || known) next = setClassPackage(next, id, target);
  }
  return next;
}

/**
 * The classes of a moved package that are not among the moves, moved as far as their package: f-flow
 * reports only the package for a move with the keyboard.
 */
function carried(
  diagram: ClassDiagram,
  elements: ReadonlyMap<string, Rect>,
  moves: readonly CanvasMove[],
): CanvasMove[] {
  const targets = new Map(moves.map(({ id, position }) => [id, position]));
  return diagram.classes.flatMap(({ id, package: within }) => {
    const target = within === undefined ? undefined : targets.get(within);
    if (target === undefined || targets.has(id)) return [];
    const from = elements.get(within!);
    if (!from || !diagram.packages.some((p) => p.id === within)) return [];
    const { x, y } = elements.get(id)!;
    return [{ id, position: { x: x + target.x - from.x, y: y + target.y - from.y } }];
  });
}

/**
 * Removes the relations, the classes with their relations, and the packages; classes of a removed
 * package stay.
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

/** Whether a class or package has a given position or size. */
export function isArranged({ packages, classes }: ClassDiagram): boolean {
  return packages.some((p) => p.position || p.size) || classes.some((c) => c.position);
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

/** The room left between a class and one added beside it. */
const BESIDE_GAP = 40;

/**
 * A new class beside another one and in its package: to the right, else below, left or above,
 * where it covers nothing and its package does not grow over anything else. A package with a given
 * size is only enlarged when no such place is left inside. Like a move, it first stores where
 * everything is, so that nothing else is arranged anew.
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
  const box = within && elements.get(within.id)!;
  const others = [...diagram.classes, ...diagram.packages]
    .filter((element) => element.id !== within?.id)
    .map((element) => elements.get(element.id)!);
  // What the package covers already is no reason to look further.
  const foreign = box ? others.filter((other) => !overlaps(box, other)) : [];

  // Beside the class itself, else beside the nearest one of its package.
  const from = elements.get(beside)!;
  const distance = (r: Rect) => Math.hypot(r.x - from.x, r.y - from.y);
  const anchors = diagram.classes
    .filter((c) => c.id === beside || (within && c.package === within.id))
    .map((c) => elements.get(c.id)!)
    .sort((a, b) => distance(a) - distance(b));
  const places = anchors
    .flatMap((anchor) => placesBeside(anchor, size, others))
    .map((rect) => ({ rect, grown: box && grow(box, rect, within!.size !== undefined) }));
  const free = places.filter(
    ({ grown }) => !grown || !foreign.some((other) => overlaps(grown, other)),
  );
  const { rect, grown } =
    (within?.size && free.find((place) => place.grown === box)) || free[0] || places[0]!;

  let next = moveClass(added, id, { x: rect.x, y: rect.y });
  if (grown && grown !== box) {
    const { x, y, width, height } = grown;
    const moved = x !== box!.x || y !== box!.y;
    next = changePackage(next, within!.id, {
      ...(moved ? { position: { x, y } } : {}),
      // A package without a size follows its classes by itself.
      ...(within!.size ? { size: { width, height } } : {}),
    });
  }
  return { diagram: next, id };
}

/**
 * The first free place to the right of a rectangle, below it, left of it and above it, each past
 * whatever is in the way there.
 */
function placesBeside(
  from: Rect,
  { width, height }: Rect,
  others: readonly Rect[],
): readonly Rect[] {
  const slide = (start: Point, past: (other: Rect) => Partial<Point>): Rect => {
    let rect = { ...start, width, height };
    for (;;) {
      const other = others.find((candidate) => overlaps(rect, candidate));
      if (!other) return rect;
      rect = { ...rect, ...past(other) };
    }
  };
  const { x, y } = from;
  return [
    slide({ x: x + from.width + BESIDE_GAP, y }, (o) => ({ x: o.x + o.width + BESIDE_GAP })),
    slide({ x, y: y + from.height + BESIDE_GAP }, (o) => ({ y: o.y + o.height + BESIDE_GAP })),
    slide({ x: x - BESIDE_GAP - width, y }, (o) => ({ x: o.x - BESIDE_GAP - width })),
    slide({ x, y: y - BESIDE_GAP - height }, (o) => ({ y: o.y - BESIDE_GAP - height })),
  ];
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

/** A class moved by a distance, as if dragged there. */
export function nudgeClass(diagram: ClassDiagram, id: string, by: Point): ClassDiagram {
  if (!diagram.classes.some((c) => c.id === id)) return diagram;
  const { x, y } = layoutClassDiagram(diagram).elements.get(id)!;
  return moveElements(diagram, [{ id, position: { x: x + by.x, y: y + by.y } }]);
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

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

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
  if ('method' in read) {
    return {
      diagram:
        list === 'methods'
          ? changeMethod(diagram, classId, index, read.method)
          : addMethod(removeAttribute(diagram, classId, index), classId, read.method),
    };
  }
  return {
    diagram:
      list === 'attributes'
        ? changeAttribute(diagram, classId, index, read.attribute)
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
