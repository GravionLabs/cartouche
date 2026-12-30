// What the gestures on a canvas do to elements that lie in others, for whatever kind has them.
import {
  type Direction,
  placesBeside,
  type Point,
  type Rect,
  type Spacing,
  SPACING_GAPS,
} from '@gravionlabs/cartouche-format';
import { ancestorsOf, coversElements, nestingOf } from '@gravionlabs/cartouche-uml';
import type { CanvasDrag, CanvasMove, CanvasOpenLine } from '../canvas/canvas-model';
import { nextPlaces } from './next-place';

export interface NestedElement {
  readonly id: string;
  /** The id of the element this one lies in. */
  readonly parent?: string;
  readonly position?: Point;
}

/** The ids of the elements that others lie in; none of a circle of parents, as in layout and SVG. */
export function holdersOf(elements: readonly NestedElement[]): ReadonlySet<string> {
  return new Set(nestingOf(elements).childrenOf.keys());
}

/**
 * The elements with the positions `at` gives; one without keeps what it has. The list itself when
 * nothing changes.
 */
export function placeElements<T extends NestedElement>(
  elements: readonly T[],
  at: (element: T) => Point | undefined,
): readonly T[] {
  let differs = false;
  const placed = elements.map((element) => {
    const point = at(element);
    if (!point) return element;
    // A position the element has already stays as it is.
    if (element.position && element.position.x === point.x && element.position.y === point.y) {
      return element;
    }
    differs = true;
    return { ...element, position: { x: point.x, y: point.y } };
  });
  return differs ? placed : elements;
}

/**
 * Stores where elements were moved to; `rects` is where they are drawn. An element that others lie
 * in has no position, so a move of it moves those inside; f-flow may report only it, as for a move
 * with the keyboard. The automatic layout would arrange the rest anew around what has a position, so
 * the first move also stores where everything else is.
 */
export function movedElements<T extends NestedElement>(
  elements: readonly T[],
  rects: ReadonlyMap<string, Rect>,
  moves: readonly CanvasMove[],
): readonly T[] {
  const ids = new Set(elements.map(({ id }) => id));
  const moved = new Map(
    moves.flatMap(({ id, position }): [string, Point][] => {
      const rect = rects.get(id);
      const to = { x: Math.round(position.x), y: Math.round(position.y) };
      return ids.has(id) && rect && (to.x !== rect.x || to.y !== rect.y) ? [[id, to]] : [];
    }),
  );
  if (moved.size === 0) return elements;

  const holders = holdersOf(elements);
  const nesting = nestingOf(elements);
  return placeElements(elements, ({ id }) => {
    if (holders.has(id)) return undefined;
    const own = moved.get(id);
    if (own) return own;
    const rect = rects.get(id)!;
    const holder = ancestorsOf(nesting, id).find((at) => moved.has(at));
    if (holder === undefined) return rect;
    const from = rects.get(holder)!;
    const to = moved.get(holder)!;
    return { x: rect.x + to.x - from.x, y: rect.y + to.y - from.y };
  });
}

/**
 * The selected elements that can be aligned and distributed: those of the selection that lie in no
 * other selected one, as they move with it; none unless they all have the same parent.
 */
export function arrangeableIn(
  elements: readonly NestedElement[],
  ids: readonly string[],
): readonly string[] {
  const nesting = nestingOf(elements);
  const chosen = new Set(ids);
  const outer = elements.filter(
    ({ id }) => chosen.has(id) && !ancestorsOf(nesting, id).some((a) => chosen.has(a)),
  );
  const parents = new Set(outer.map(({ id }) => nesting.parentOf.get(id)));
  return parents.size > 1 ? [] : outer.map(({ id }) => id);
}

/** The moves that align or distribute the selection; none for fewer than `least` of them. */
export function arrangingMoves(
  elements: readonly NestedElement[],
  rects: ReadonlyMap<string, Rect>,
  ids: readonly string[],
  least: number,
  places: (rects: readonly Rect[]) => readonly Point[],
): readonly CanvasMove[] {
  const chosen = arrangeableIn(elements, ids);
  if (chosen.length < least) return [];
  const to = places(chosen.map((id) => rects.get(id)!));
  return chosen.map((id, i) => ({ id, position: to[i]! }));
}

/**
 * What a kind with elements inside others tells about them, so that they can be dropped into each
 * other and put there without a pointer.
 */
export interface NestedKind<D, E extends NestedElement> {
  readonly elements: (diagram: D) => readonly E[];
  readonly withElements: (diagram: D, elements: readonly E[]) => D;
  /** Where the layout draws each element. */
  readonly rects: (diagram: D) => ReadonlyMap<string, Rect>;
  readonly spacing: (diagram: D) => Spacing | undefined;
  /** Whether the types allow `element` to lie in `parent`. */
  readonly mayHold: (parent: E, element: E) => boolean;
  /**
   * The elements that take all of these, where more than the types says so, such as their relations.
   */
  readonly allowedParents?: (diagram: D, ids: readonly string[]) => readonly NestedElement[];
  /** Whether `element` may be taken out of all others; without it, it may. */
  readonly mayLeave?: (element: E) => boolean;
  readonly setParent: (diagram: D, id: string, parent: string | undefined) => D;
  /** Moves the element, and those in it, by the offset. */
  readonly move: (diagram: D, id: string, by: Point) => D;
  /** Where in its parent the first element inside goes, from the parent's top left corner. */
  readonly firstPlace: (parent: E) => Point;
  /**
   * What else follows when elements were moved one by one: `after` is `before` with all of them.
   */
  readonly settled?: (before: D, after: D) => D;
  /** What a screen reader calls the element. */
  readonly nameOf: (element: E) => string;
}

/**
 * What it takes to say where dragged elements would go; lanes, which only take elements and are
 * not dragged themselves, tell no more than this.
 */
export type DropKind<D, E extends NestedElement> = Pick<
  NestedKind<D, E>,
  'elements' | 'rects' | 'mayHold' | 'nameOf' | 'allowedParents' | 'mayLeave'
>;

/** Stores where elements were moved to, with those inside them; see {@link movedElements}. */
export function movedInDiagram<D, E extends NestedElement>(
  kind: NestedKind<D, E>,
  diagram: D,
  moves: readonly CanvasMove[],
): D {
  return withElements(
    kind,
    diagram,
    movedElements(kind.elements(diagram), kind.rects(diagram), moves),
  );
}

/**
 * The elements among `ids` that go somewhere as a whole: those in no other of them. What lies in
 * them goes along.
 */
export function outermostOf(
  elements: readonly NestedElement[],
  ids: readonly string[],
): readonly string[] {
  const chosen = new Set(ids);
  const nesting = nestingOf(elements);
  return elements.flatMap(({ id }) =>
    chosen.has(id) && !ancestorsOf(nesting, id).some((at) => chosen.has(at)) ? [id] : [],
  );
}

/** The elements that can take all of these: neither one of them nor in one, and of a fitting type. */
export function parentsFor<D, E extends NestedElement>(
  kind: DropKind<D, E>,
  diagram: D,
  ids: readonly string[],
): readonly E[] {
  const elements = kind.elements(diagram);
  const moved = new Set(outermostOf(elements, ids));
  if (moved.size === 0) return [];
  const nesting = nestingOf(elements);
  const going = elements.filter(({ id }) => moved.has(id));
  const allowed =
    kind.allowedParents && new Set(kind.allowedParents(diagram, [...moved]).map(({ id }) => id));
  return elements.filter(
    (parent) =>
      (allowed?.has(parent.id) ?? true) &&
      !moved.has(parent.id) &&
      !ancestorsOf(nesting, parent.id).some((at) => moved.has(at)) &&
      going.every((element) => kind.mayHold(parent, element)),
  );
}

/** The innermost element under the point that can take these; of two beside each other, the upper. */
export function dropTargetOf<D, E extends NestedElement>(
  kind: DropKind<D, E>,
  diagram: D,
  ids: readonly string[],
  at: Point,
): string | undefined {
  const rects = kind.rects(diagram);
  const nesting = nestingOf(kind.elements(diagram));
  let found: { id: string; depth: number } | undefined;
  for (const { id } of parentsFor(kind, diagram, ids)) {
    const { x, y, width, height } = rects.get(id)!;
    if (at.x < x || at.y < y || at.x > x + width || at.y > y + height) continue;
    const depth = ancestorsOf(nesting, id).length;
    if (!found || depth >= found.depth) found = { id, depth };
  }
  return found?.id;
}

/** Those of {@link outermostOf} that would get another parent; none if `parent` cannot take them. */
export function changingParentOf<D, E extends NestedElement>(
  kind: DropKind<D, E>,
  diagram: D,
  ids: readonly string[],
  parent: string | undefined,
): readonly string[] {
  if (parent !== undefined && !parentsFor(kind, diagram, ids).some(({ id }) => id === parent)) {
    return [];
  }
  const elements = kind.elements(diagram);
  const { parentOf } = nestingOf(elements);
  const stays = new Set(
    parent === undefined && kind.mayLeave
      ? elements.filter((element) => !kind.mayLeave!(element)).map(({ id }) => id)
      : [],
  );
  return outermostOf(elements, ids).filter((id) => parentOf.get(id) !== parent && !stays.has(id));
}

/** The element to mark while these are dragged: the one that would take them as a new parent. */
export function markedTarget<D, E extends NestedElement>(
  kind: DropKind<D, E>,
  diagram: D,
  { ids, at }: CanvasDrag,
): string | undefined {
  const target = dropTargetOf(kind, diagram, ids, at);
  return changingParentOf(kind, diagram, ids, target).length > 0 ? target : undefined;
}

/**
 * Stores a drag: the move, and where the pointer let go, the element the dragged ones now lie in,
 * with what a screen reader is told about that. A move without a pointer only moves.
 */
export function droppedElements<D, E extends NestedElement>(
  kind: NestedKind<D, E>,
  diagram: D,
  moves: readonly CanvasMove[],
): { readonly diagram: D; readonly message?: string } {
  const moved = movedInDiagram(kind, diagram, moves);
  const at = moves.find((move) => move.at)?.at;
  if (!at) return { diagram: moved };
  const ids = moves.map(({ id }) => id);
  const parent = dropTargetOf(kind, diagram, ids, at);
  return {
    diagram: changeParents(kind, diagram, moved, ids, parent),
    message: parentChangeTextOf(kind, diagram, ids, parent),
  };
}

/**
 * Puts the elements into `parent`, or with `undefined` out of all, and sets them down there, as
 * without a pointer. No other element is moved.
 */
export function putIntoParent<D, E extends NestedElement>(
  kind: NestedKind<D, E>,
  diagram: D,
  ids: readonly string[],
  parent: string | undefined,
): D {
  const changing = changingParentOf(kind, diagram, ids, parent);
  if (changing.length === 0) return diagram;
  let next = changeParents(kind, diagram, diagram, ids, parent);

  const all = kind.rects(diagram);
  const rects = changing.map((id) => all.get(id)!);
  const gap = SPACING_GAPS[kind.spacing(diagram) ?? 'normal'].node;
  const size = {
    width: rects.reduce((sum, rect) => sum + rect.width, gap * (rects.length - 1)),
    height: Math.max(...rects.map((rect) => rect.height)),
  };
  const spot = freeSpot(kind, diagram, changing, parent, size, gap);
  let x = spot.x;
  changing.forEach((id, i) => {
    next = kind.move(next, id, { x: x - rects[i]!.x, y: spot.y - rects[i]!.y });
    x += rects[i]!.width + gap;
  });
  return kind.settled ? kind.settled(diagram, next) : next;
}

/** What a screen reader is told about {@link changingParentOf}; `undefined` if nothing changes. */
export function parentChangeTextOf<D, E extends NestedElement>(
  kind: DropKind<D, E>,
  diagram: D,
  ids: readonly string[],
  parent: string | undefined,
): string | undefined {
  const changing = changingParentOf(kind, diagram, ids, parent);
  if (changing.length === 0) return undefined;
  const elements = kind.elements(diagram);
  const { parentOf } = nestingOf(elements);
  const nameOf = (id: string) => kind.nameOf(elements.find((e) => e.id === id)!);
  const names = (of: readonly string[]) => [...new Set(of)].map(nameOf).join(' and ');
  if (parent !== undefined) return `${names(changing)} moved into ${nameOf(parent)}`;
  return `${names(changing)} moved out of ${names(changing.map((id) => parentOf.get(id)!))}`;
}

/**
 * What choosing a parent in the inspector does, `''` for none, with what a screen reader is told.
 */
export function chosenParent<D, E extends NestedElement>(
  kind: NestedKind<D, E>,
  diagram: D,
  ids: readonly string[],
  to: string,
): { readonly diagram: D; readonly message?: string } {
  const parent = to || undefined;
  const next = putIntoParent(kind, diagram, ids, parent);
  return {
    // An element of a circle of parents counts as in none; "None" still has to take its parent away.
    diagram: next === diagram && ids.length === 1 ? kind.setParent(diagram, ids[0]!, parent) : next,
    message: parentChangeTextOf(kind, diagram, ids, parent),
  };
}

/**
 * A new element beside another one, in the same parent: to the right, else below, left or above,
 * where it covers nothing. Like a move, it first stores where everything is, so that nothing else
 * is arranged anew. `add` adds the element, as the last one.
 *
 * With `flow`, the direction of the diagram, the element draws the flow on: it goes ahead first, and
 * while no element has a position none is stored, so that the automatic layout places the new one.
 */
export function addedBeside<D, E extends NestedElement>(
  kind: NestedKind<D, E>,
  diagram: D,
  beside: string,
  add: (diagram: D, parent: string | undefined) => { diagram: D; id?: string },
  flow?: Direction,
): { diagram: D; id?: string } {
  const before = kind.elements(diagram);
  if (!before.some((e) => e.id === beside)) return { diagram };
  const nesting = nestingOf(before);
  if (flow && !before.some((e) => e.position)) return add(diagram, nesting.parentOf.get(beside));
  const rects = kind.rects(diagram);
  const holders = holdersOf(before);
  const pinned = placed(kind, diagram, ({ id }) => (holders.has(id) ? undefined : rects.get(id)));
  const { diagram: added, id } = add(pinned, nesting.parentOf.get(beside));
  if (id === undefined) return { diagram };
  const above = new Set(ancestorsOf(nesting, beside));
  const places = placesBeside(
    rects.get(beside)!,
    kind.rects(added).get(id)!,
    before.filter((e) => !above.has(e.id)).map((e) => rects.get(e.id)!),
    { direction: flow },
  );
  const candidates = places.map(({ x, y }) =>
    placed(kind, added, (element) => (element.id === id ? { x, y } : undefined)),
  );
  // The elements around the new one grow, and must not grow over others.
  const clear = candidates.find(
    (next) => !coversElements(before, kind.elements(next), rects, kind.rects(next)),
  );
  return { diagram: clear ?? candidates[0]!, id };
}

/** What a line let go on the canvas gets: the menu of what to add there, or nothing. */
export interface NextOffer {
  readonly menu: boolean;
  /** Why there is no menu, where that is to be told. */
  readonly reason?: string;
}

/**
 * No menu on a group, where a line ends at the group or nowhere, nor without the element it comes
 * from. `refusal` says why no line may leave that element.
 */
export function nextOfferOf<D, E extends NestedElement>(
  kind: NestedKind<D, E>,
  diagram: D,
  { sourceId, at }: Pick<CanvasOpenLine, 'sourceId' | 'at'>,
  isGroup: (element: E) => boolean,
  refusal?: string,
): NextOffer {
  const elements = kind.elements(diagram);
  const rects = kind.rects(diagram);
  const onGroup = elements.some((element) => {
    if (!isGroup(element)) return false;
    const { x, y, width, height } = rects.get(element.id)!;
    return at.x >= x && at.y >= y && at.x <= x + width && at.y <= y + height;
  });
  if (onGroup || !elements.some(({ id }) => id === sourceId)) return { menu: false };
  return refusal === undefined ? { menu: true } : { menu: false, reason: refusal };
}

/**
 * A new element outside of all others, with its middle where a line was let go: on the grid with a
 * `gap`, and moved on from where it would cover another one. Like a move, it first stores where
 * everything is. `add` adds the element and the line to it, the element as the last one.
 */
export function addedAt<D, E extends NestedElement>(
  kind: NestedKind<D, E>,
  diagram: D,
  { at, gap }: { readonly at: Point; readonly gap?: number },
  add: (diagram: D) => { diagram: D; id?: string },
): { diagram: D; id?: string } {
  const before = kind.elements(diagram);
  const rects = kind.rects(diagram);
  const holders = holdersOf(before);
  const pinned = placed(kind, diagram, ({ id }) => (holders.has(id) ? undefined : rects.get(id)));
  const { diagram: added, id } = add(pinned);
  if (id === undefined) return { diagram };
  // The sizes with the line, which can make the bar it comes from longer.
  const sizes = kind.rects(added);
  const others = before.map((element): Rect => {
    const { x, y } = rects.get(element.id)!;
    return { ...sizes.get(element.id)!, x, y };
  });
  const [place] = nextPlaces(sizes.get(id)!, at, others, undefined, gap);
  return { diagram: placed(kind, added, (element) => (element.id === id ? place : undefined)), id };
}

/**
 * A new element in the middle of the line between the two `ends`, in the innermost element both lie
 * in. While no element has a position, none is stored. Else it is moved on from where it would cover
 * another one, and like a move, it first stores where everything is. `add` adds the element and
 * changes the lines, the element as the last one.
 */
export function insertedAt<D, E extends NestedElement>(
  kind: NestedKind<D, E>,
  diagram: D,
  {
    ends: [from, to],
    at,
    gap,
  }: { readonly ends: readonly [string, string]; readonly at: Point; readonly gap?: number },
  add: (diagram: D, parent: string | undefined) => { diagram: D; id?: string },
): { diagram: D; id?: string } {
  const before = kind.elements(diagram);
  const nesting = nestingOf(before);
  const around = new Set(ancestorsOf(nesting, to));
  const parent = ancestorsOf(nesting, from).find((id) => around.has(id));
  if (!before.some((e) => e.position)) {
    const result = add(diagram, parent);
    return result.id === undefined ? { diagram } : result;
  }
  const { diagram: added, id } = add(pinnedAll(kind, diagram), parent);
  if (id === undefined) return { diagram };
  return { diagram: placedNear(kind, diagram, added, { id, parent, at, gap }), id };
}

/**
 * A new element with its middle at a point, in the innermost element under it that may hold it, else
 * in none: on the grid with a `gap`, and moved on from where it would cover another one. Like a move,
 * it first stores where everything is. `add` adds the element outside of all others.
 */
export function addedUnder<D, E extends NestedElement>(
  kind: NestedKind<D, E>,
  diagram: D,
  { at, gap }: { readonly at: Point; readonly gap?: number },
  add: (diagram: D) => { diagram: D; id?: string },
): { diagram: D; id?: string } {
  const { diagram: added, id } = add(pinnedAll(kind, diagram));
  if (id === undefined) return { diagram };
  // Where the others are drawn now: the new element is not to move what it is looked for under.
  const rects = kind.rects(diagram);
  const parent = dropTargetOf({ ...kind, rects: () => rects }, added, [id], at);
  const held = parent === undefined ? added : kind.setParent(added, id, parent);
  return { diagram: placedNear(kind, diagram, held, { id, parent, at, gap }), id };
}

/**
 * Gives the new element `id` of `added`, which is `diagram` with it in `parent`, the free place
 * nearest to `at`, its middle.
 */
function placedNear<D, E extends NestedElement>(
  kind: NestedKind<D, E>,
  diagram: D,
  added: D,
  {
    id,
    parent,
    at,
    gap,
  }: {
    readonly id: string;
    readonly parent: string | undefined;
    readonly at: Point;
    readonly gap?: number;
  },
): D {
  const before = kind.elements(diagram);
  const rects = kind.rects(diagram);
  const nesting = nestingOf(before);
  const sizes = kind.rects(added);
  const above = new Set(parent === undefined ? [] : [parent, ...ancestorsOf(nesting, parent)]);
  const others = before
    .filter((element) => !above.has(element.id))
    .map((element): Rect => {
      const { x, y } = rects.get(element.id)!;
      return { ...sizes.get(element.id)!, x, y };
    });
  const candidates = nextPlaces(sizes.get(id)!, at, others, undefined, gap).map((place) =>
    placed(kind, added, (element) => (element.id === id ? place : undefined)),
  );
  // The elements around the new one grow, and must not grow over others.
  const clear = candidates.find(
    (next) => !coversElements(before, kind.elements(next), rects, kind.rects(next)),
  );
  return clear ?? candidates[0]!;
}

/** The diagram with every element stored where it is drawn; those that hold others follow them. */
function pinnedAll<D, E extends NestedElement>(kind: NestedKind<D, E>, diagram: D): D {
  const rects = kind.rects(diagram);
  const holders = holdersOf(kind.elements(diagram));
  return placed(kind, diagram, ({ id }) => (holders.has(id) ? undefined : rects.get(id)));
}

export interface ParentOption {
  readonly id: string;
  /** The name, with the id where two have the same. */
  readonly label: string;
}

/** Where the selected elements can be put without a pointer. */
export interface ParentChoice {
  /** Whether there is anything to choose. */
  readonly shown: boolean;
  /** The parent they are in, `''` for none; `undefined` where they differ. */
  readonly current: string | undefined;
  readonly parents: readonly ParentOption[];
}

export function parentChoiceOf<D, E extends NestedElement>(
  kind: DropKind<D, E>,
  diagram: D,
  ids: readonly string[],
): ParentChoice {
  const elements = kind.elements(diagram);
  const moved = outermostOf(elements, ids);
  const { parentOf } = nestingOf(elements);
  const [first, ...others] = moved.map((id) => parentOf.get(id) ?? '');
  const parents = parentsFor(kind, diagram, ids).map((element) => ({
    id: element.id,
    name: kind.nameOf(element),
  }));
  const names = parents.map(({ name }) => name);
  return {
    shown: parents.length > 0 || !!first,
    current: others.every((id) => id === first) ? (first ?? '') : undefined,
    parents: parents.map(({ id, name }) => ({
      id,
      label: names.indexOf(name) === names.lastIndexOf(name) ? name : `${name} (${id})`,
    })),
  };
}

export interface SingleParentOption extends ParentOption {
  /** What is stored although it does not fit: shown, but not to be chosen. */
  readonly refused?: boolean;
}

/**
 * The options of the field `Parent` for one element that has `parent`: those of `choice`, and that
 * parent also where the element may not have it.
 */
export function parentOptionsOf<D, E extends NestedElement>(
  kind: DropKind<D, E>,
  diagram: D,
  { parents }: ParentChoice,
  parent: string | undefined,
): readonly SingleParentOption[] {
  if (parent === undefined || parents.some(({ id }) => id === parent)) return parents;
  const holder = kind.elements(diagram).find((e) => e.id === parent);
  return [...parents, { id: parent, label: holder ? kind.nameOf(holder) : parent, refused: true }];
}

const withElements = <D, E extends NestedElement>(
  kind: NestedKind<D, E>,
  diagram: D,
  elements: readonly E[],
): D => (elements === kind.elements(diagram) ? diagram : kind.withElements(diagram, elements));

/** The diagram with the positions `at` gives; an element without one keeps what it has. */
const placed = <D, E extends NestedElement>(
  kind: NestedKind<D, E>,
  diagram: D,
  at: (element: E) => Point | undefined,
): D => withElements(kind, diagram, placeElements(kind.elements(diagram), at));

/**
 * Gives those of `ids` that change their parent the new one, in `diagram`, which is `before` with
 * what was moved. Every element keeps its place: the automatic layout would arrange the others
 * anew, and one that nothing lies in any more stays where it was. Relations stay as they are.
 */
function changeParents<D, E extends NestedElement>(
  kind: NestedKind<D, E>,
  before: D,
  diagram: D,
  ids: readonly string[],
  parent: string | undefined,
): D {
  const changing = changingParentOf(kind, before, ids, parent);
  if (changing.length === 0) return diagram;
  const holders = holdersOf(kind.elements(diagram));
  const rects = kind.rects(diagram);
  const pinned = placed(kind, diagram, ({ id }) => (holders.has(id) ? undefined : rects.get(id)));
  const next = changing.reduce((result, id) => kind.setParent(result, id, parent), pinned);

  const left = holdersOf(kind.elements(next));
  const was = kind.rects(before);
  return placed(kind, next, ({ id }) =>
    holders.has(id) && !left.has(id) ? was.get(id) : undefined,
  );
}

/** Where elements of this size together are set down in their new parent, or outside of all. */
function freeSpot<D, E extends NestedElement>(
  kind: NestedKind<D, E>,
  diagram: D,
  moved: readonly string[],
  parent: string | undefined,
  size: { readonly width: number; readonly height: number },
  gap: number,
): Point {
  const elements = kind.elements(diagram);
  const rects = kind.rects(diagram);
  const nesting = nestingOf(elements);
  const goes = (id: string) => [id, ...ancestorsOf(nesting, id)].some((at) => moved.includes(at));
  let beside: readonly string[];
  if (parent === undefined) {
    // Beside the outermost elements that are left.
    beside = moved.map((id) => ancestorsOf(nesting, id).at(-1)!);
  } else {
    beside = (nesting.childrenOf.get(parent) ?? []).map(({ id }) => id).filter((id) => !goes(id));
    if (beside.length === 0) {
      // Where the parent is, which grows around them.
      const { x, y } = rects.get(parent)!;
      const first = kind.firstPlace(elements.find((e) => e.id === parent)!);
      return { x: x + first.x, y: y + first.y };
    }
  }
  const box = union(beside.map((id) => rects.get(id)!));
  const right = { x: box.x + box.width + gap, y: box.y };
  const below = { x: box.x, y: box.y + box.height + gap };
  const around = new Set(parent === undefined ? [] : [parent, ...ancestorsOf(nesting, parent)]);
  const others = elements
    .filter(({ id }) => !goes(id) && !around.has(id))
    .map(({ id }) => rects.get(id)!);
  const free = [right, below].find((spot) =>
    others.every(
      (other) =>
        spot.x >= other.x + other.width ||
        other.x >= spot.x + size.width ||
        spot.y >= other.y + other.height ||
        other.y >= spot.y + size.height,
    ),
  );
  if (free) return free;
  if (parent !== undefined) return below;
  const all = union(others);
  return { x: box.x, y: all.y + all.height + gap };
}

/** The smallest rectangle around all. */
export function union(rects: readonly Rect[]): Rect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    width: Math.max(...rects.map((r) => r.x + r.width)) - x,
    height: Math.max(...rects.map((r) => r.y + r.height)) - y,
  };
}
