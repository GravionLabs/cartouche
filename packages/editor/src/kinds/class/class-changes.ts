// What the gestures on the canvas do to a class diagram; each is one call of `DocumentStore.apply`.
import type { Direction, Point, Rect, Spacing } from '@gravionlabs/cartouche-format';
import {
  addClass,
  addPackage,
  addRelation,
  changeClass,
  changePackage,
  changeRelation,
  type ClassDiagram,
  layoutClassDiagram,
  moveClass,
  removeClass,
  removePackage,
  removeRelation,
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
 * A new class to the right of another one and in its package, past whatever is in the way there.
 * Like a move, it first stores where everything is, so that nothing else is arranged anew.
 */
export function addClassBeside(
  diagram: ClassDiagram,
  beside: string,
): { diagram: ClassDiagram; id?: string } {
  const source = diagram.classes.find((c) => c.id === beside);
  if (!source) return { diagram };
  const { elements } = layoutClassDiagram(diagram);
  const within = diagram.packages.find((p) => p.id === source.package)?.id;
  const next = addClass(pinned(diagram, elements), {
    name: freeName('Class', diagram.classes),
    package: within,
  });
  const id = next.classes.at(-1)!.id;
  const from = elements.get(beside)!;
  const { width, height } = layoutClassDiagram(next).elements.get(id)!;
  const obstacles = [...diagram.classes, ...diagram.packages]
    .filter((element) => element.id !== within)
    .map((element) => elements.get(element.id)!)
    .sort((a, b) => a.x - b.x);
  let x = from.x + from.width + BESIDE_GAP;
  for (const other of obstacles) {
    const inTheWay =
      other.x < x + width &&
      other.x + other.width > x &&
      other.y < from.y + height &&
      other.y + other.height > from.y;
    if (inTheWay) x = other.x + other.width + BESIDE_GAP;
  }
  return { diagram: moveClass(next, id, { x, y: from.y }), id };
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

const contains = ({ x, y, width, height }: Rect, point: Point): boolean =>
  point.x >= x && point.x <= x + width && point.y >= y && point.y <= y + height;
