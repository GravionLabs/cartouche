// What the gestures on the canvas do to a state diagram; each is one call of `DocumentStore.apply`.
import {
  addState,
  addTransition,
  changeState,
  changeTransition,
  coversStates,
  layoutStateDiagram,
  moveState,
  nestingOf,
  removeState,
  removeTransition,
  setStateDirection,
  setStateParent,
  setStateSpacing,
  STATE_PADDING,
  stateAncestorsOf,
  stateSize,
  type State,
  type StateDiagram,
  type StateType,
} from '@gravionlabs/cartouche-uml';
import {
  alignedPlaces,
  type Alignment,
  type Axis,
  type Direction,
  distributedPlaces,
  placesBeside,
  type Point,
  type Rect,
  type Spacing,
  SPACING_GAPS,
} from '@gravionlabs/cartouche-format';
import type { CanvasLink, CanvasMove, CanvasRelink } from '../../canvas/canvas-model';
import { stateName } from './state-texts';

/** The ids of the states that others lie in; none of a circle of parents, as in layout and SVG. */
export function holdersOf({ states }: StateDiagram): ReadonlySet<string> {
  return new Set(nestingOf(states).childrenOf.keys());
}

/**
 * Stores where states were moved to. A state that others lie in has no position, so a move of it
 * moves those inside; f-flow may report only it, as for a move with the keyboard. The automatic
 * layout would arrange the rest anew around what has a position, so the first move also stores where
 * everything else is.
 */
export function moveElements(diagram: StateDiagram, moves: readonly CanvasMove[]): StateDiagram {
  const { elements } = layoutStateDiagram(diagram);
  const states = new Set(diagram.states.map(({ id }) => id));
  const moved = new Map(
    moves.flatMap(({ id, position }): [string, Point][] => {
      const rect = elements.get(id);
      const to = { x: Math.round(position.x), y: Math.round(position.y) };
      return states.has(id) && rect && (to.x !== rect.x || to.y !== rect.y) ? [[id, to]] : [];
    }),
  );
  if (moved.size === 0) return diagram;

  const holders = holdersOf(diagram);
  const nesting = nestingOf(diagram.states);
  return place(diagram, (state) => {
    if (holders.has(state.id)) return undefined;
    const own = moved.get(state.id);
    if (own) return own;
    const rect = elements.get(state.id)!;
    const holder = stateAncestorsOf(nesting, state.id).find((id) => moved.has(id));
    if (holder === undefined) return rect;
    const from = elements.get(holder)!;
    const to = moved.get(holder)!;
    return { x: rect.x + to.x - from.x, y: rect.y + to.y - from.y };
  });
}

/**
 * Stores a drag: the move, and where the pointer let go, the state the dragged ones now lie in. A
 * move without a pointer only moves.
 */
export function dropElements(diagram: StateDiagram, moves: readonly CanvasMove[]): StateDiagram {
  const next = moveElements(diagram, moves);
  const at = moves.find((move) => move.at)?.at;
  if (!at) return next;
  const ids = moves.map(({ id }) => id);
  return changeParents(diagram, next, ids, dropTarget(diagram, ids, at));
}

/**
 * The states among `ids` that go somewhere as a whole: those in no other of them. What lies in them
 * goes along.
 */
export function outermost({ states }: StateDiagram, ids: readonly string[]): readonly string[] {
  const chosen = new Set(ids);
  const nesting = nestingOf(states);
  return states.flatMap(({ id }) =>
    chosen.has(id) && !stateAncestorsOf(nesting, id).some((at) => chosen.has(at)) ? [id] : [],
  );
}

/** The states that can take these: of the type `state`, and neither one of them nor in one. */
export function possibleParents(diagram: StateDiagram, ids: readonly string[]): readonly State[] {
  const moved = new Set(outermost(diagram, ids));
  if (moved.size === 0) return [];
  const nesting = nestingOf(diagram.states);
  return diagram.states.filter(
    ({ id, type }) =>
      type === 'state' &&
      !moved.has(id) &&
      !stateAncestorsOf(nesting, id).some((at) => moved.has(at)),
  );
}

/** The innermost state under the point that can take these; of two beside each other, the upper. */
export function dropTarget(
  diagram: StateDiagram,
  ids: readonly string[],
  at: Point,
): string | undefined {
  const { elements } = layoutStateDiagram(diagram);
  const nesting = nestingOf(diagram.states);
  let found: { id: string; depth: number } | undefined;
  for (const { id } of possibleParents(diagram, ids)) {
    const { x, y, width, height } = elements.get(id)!;
    if (at.x < x || at.y < y || at.x > x + width || at.y > y + height) continue;
    const depth = stateAncestorsOf(nesting, id).length;
    if (!found || depth >= found.depth) found = { id, depth };
  }
  return found?.id;
}

/** Those of {@link outermost} that would get another parent; none if `parent` cannot take them. */
export function changingParent(
  diagram: StateDiagram,
  ids: readonly string[],
  parent: string | undefined,
): readonly string[] {
  if (parent !== undefined && !possibleParents(diagram, ids).some(({ id }) => id === parent)) {
    return [];
  }
  const { parentOf } = nestingOf(diagram.states);
  return outermost(diagram, ids).filter((id) => parentOf.get(id) !== parent);
}

/**
 * Puts the states into `parent`, or with `undefined` out of all, and sets them down there, as
 * without a pointer. No other state is moved.
 */
export function putInto(
  diagram: StateDiagram,
  ids: readonly string[],
  parent: string | undefined,
): StateDiagram {
  const changing = changingParent(diagram, ids, parent);
  if (changing.length === 0) return diagram;
  let next = changeParents(diagram, diagram, ids, parent);

  const { elements } = layoutStateDiagram(diagram);
  const rects = changing.map((id) => elements.get(id)!);
  const gap = SPACING_GAPS[diagram.spacing ?? 'normal'].node;
  const size = {
    width: rects.reduce((sum, rect) => sum + rect.width, gap * (rects.length - 1)),
    height: Math.max(...rects.map((rect) => rect.height)),
  };
  const spot = freeSpot(diagram, changing, parent, size, gap);
  let x = spot.x;
  changing.forEach((id, i) => {
    next = moveState(next, id, { x: x - rects[i]!.x, y: spot.y - rects[i]!.y });
    x += rects[i]!.width + gap;
  });
  return next;
}

/** Where states of this size together are set down in their new parent, or outside of all. */
function freeSpot(
  diagram: StateDiagram,
  moved: readonly string[],
  parent: string | undefined,
  size: { readonly width: number; readonly height: number },
  gap: number,
): Point {
  const { elements } = layoutStateDiagram(diagram);
  const nesting = nestingOf(diagram.states);
  const goes = (id: string) =>
    [id, ...stateAncestorsOf(nesting, id)].some((at) => moved.includes(at));
  let beside: readonly string[];
  if (parent === undefined) {
    // Beside the outermost states that are left.
    beside = moved.map((id) => stateAncestorsOf(nesting, id).at(-1)!);
  } else {
    beside = (nesting.childrenOf.get(parent) ?? []).map(({ id }) => id).filter((id) => !goes(id));
    if (beside.length === 0) {
      // Where the state is, which grows around them.
      const state = diagram.states.find((s) => s.id === parent)!;
      const { x, y } = elements.get(parent)!;
      return { x: x + STATE_PADDING, y: y + stateSize(state, true).height + STATE_PADDING };
    }
  }
  const box = union(beside.map((id) => elements.get(id)!));
  const right = { x: box.x + box.width + gap, y: box.y };
  const below = { x: box.x, y: box.y + box.height + gap };
  const around = new Set(
    parent === undefined ? [] : [parent, ...stateAncestorsOf(nesting, parent)],
  );
  const others = diagram.states
    .filter(({ id }) => !goes(id) && !around.has(id))
    .map(({ id }) => elements.get(id)!);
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

/**
 * Gives those of `ids` that change their parent the new one, in `diagram`, which is `before` with
 * what was moved. Every state keeps its place: the automatic layout would arrange the others anew,
 * and a state that nothing lies in any more stays where it was. Transitions stay as they are.
 */
function changeParents(
  before: StateDiagram,
  diagram: StateDiagram,
  ids: readonly string[],
  parent: string | undefined,
): StateDiagram {
  const changing = changingParent(before, ids, parent);
  if (changing.length === 0) return diagram;
  const holders = holdersOf(diagram);
  const { elements } = layoutStateDiagram(diagram);
  const placed = place(diagram, ({ id }) => (holders.has(id) ? undefined : elements.get(id)));
  const next = changing.reduce((result, id) => setStateParent(result, id, parent), placed);

  const left = holdersOf(next);
  const was = layoutStateDiagram(before).elements;
  return place(next, ({ id }) => (holders.has(id) && !left.has(id) ? was.get(id) : undefined));
}

/** What a screen reader is told about {@link changingParent}; `undefined` if nothing changes. */
export function parentChangeText(
  diagram: StateDiagram,
  ids: readonly string[],
  parent: string | undefined,
): string | undefined {
  const changing = changingParent(diagram, ids, parent);
  if (changing.length === 0) return undefined;
  const { parentOf } = nestingOf(diagram.states);
  const nameOf = (id: string) => stateName(diagram.states.find((s) => s.id === id)!);
  const names = (of: readonly string[]) => [...new Set(of)].map(nameOf).join(' and ');
  if (parent !== undefined) return `${names(changing)} moved into ${nameOf(parent)}`;
  return `${names(changing)} moved out of ${names(changing.map((id) => parentOf.get(id)!))}`;
}

/** The diagram with the positions `at` gives; a state without one keeps what it has. */
function place(diagram: StateDiagram, at: (state: State) => Point | undefined): StateDiagram {
  let differs = false;
  const states = diagram.states.map((state) => {
    const point = at(state);
    if (!point) return state;
    // A position the state has already stays as it is.
    if (state.position && state.position.x === point.x && state.position.y === point.y) {
      return state;
    }
    differs = true;
    return { ...state, position: { x: point.x, y: point.y } };
  });
  return differs ? { ...diagram, states } : diagram;
}

/** Removes the transitions, and the states with those inside and all their transitions. */
export function removeElements(diagram: StateDiagram, ids: readonly string[]): StateDiagram {
  return ids.reduce((next, id) => removeTransition(removeState(next, id), id), diagram);
}

/** A transition from the source to the target of a drawn line. */
export function relate(
  diagram: StateDiagram,
  { sourceId, targetId }: CanvasLink,
): { diagram: StateDiagram; id?: string } {
  const next = addTransition(diagram, { from: sourceId, to: targetId });
  return next === diagram ? { diagram } : { diagram: next, id: next.transitions.at(-1)?.id };
}

/** A transition whose end was dragged to another state. */
export function moveTransitionEnd(
  diagram: StateDiagram,
  { id, sourceId, targetId }: CanvasRelink,
): StateDiagram {
  return changeTransition(diagram, id, { from: sourceId, to: targetId });
}

/** A new state, with a name no state has, or a start or end. */
export function addNewState(
  diagram: StateDiagram,
  type: StateType = 'state',
  parent?: string,
): { diagram: StateDiagram; id?: string } {
  let name: string | undefined;
  if (type === 'state') {
    const names = new Set(diagram.states.map((s) => s.name));
    name = 'State';
    for (let n = 2; names.has(name); n++) name = `State${n}`;
  }
  const next = addState(diagram, {
    type,
    ...(name === undefined ? {} : { name }),
    ...(parent === undefined ? {} : { parent }),
  });
  return next === diagram ? { diagram } : { diagram: next, id: next.states.at(-1)?.id };
}

/**
 * A new state beside another one, in the same parent: to the right, else below, left or above, where
 * it covers nothing. Like a move, it first stores where everything is, so that nothing else is
 * arranged anew.
 */
export function addStateBeside(
  diagram: StateDiagram,
  beside: string,
): { diagram: StateDiagram; id?: string } {
  if (!diagram.states.some((s) => s.id === beside)) return { diagram };
  const { elements } = layoutStateDiagram(diagram);
  const holders = holdersOf(diagram);
  const pinned = place(diagram, (state) =>
    holders.has(state.id) ? undefined : elements.get(state.id),
  );
  const nesting = nestingOf(diagram.states);
  const { diagram: added, id } = addNewState(pinned, 'state', nesting.parentOf.get(beside));
  if (id === undefined) return { diagram };
  const above = new Set(stateAncestorsOf(nesting, beside));
  const places = placesBeside(
    elements.get(beside)!,
    layoutStateDiagram(added).elements.get(id)!,
    diagram.states.filter((s) => !above.has(s.id)).map((s) => elements.get(s.id)!),
  );
  const candidates = places.map(({ x, y }) =>
    place(added, (state) => (state.id === id ? { x, y } : undefined)),
  );
  // The states around the new one grow, and must not grow over others.
  return { diagram: candidates.find((next) => !coversStates(diagram, next)) ?? candidates[0]!, id };
}

/** Nothing changes for an empty name of a state; a start or end may lose its name. */
export function renameState(diagram: StateDiagram, id: string, name: string): StateDiagram {
  return changeState(diagram, id, { name: name.trim() || undefined });
}

/**
 * The selected states that can be aligned and distributed: those of the selection that lie in no
 * other selected one, as they move with it; none unless they all have the same parent.
 */
export function arrangeable(diagram: StateDiagram, ids: readonly string[]): readonly string[] {
  const nesting = nestingOf(diagram.states);
  const chosen = new Set(ids);
  const outer = diagram.states.filter(
    ({ id }) => chosen.has(id) && !stateAncestorsOf(nesting, id).some((a) => chosen.has(a)),
  );
  const parents = new Set(outer.map(({ id }) => nesting.parentOf.get(id)));
  return parents.size > 1 ? [] : outer.map(({ id }) => id);
}

export function alignStates(
  diagram: StateDiagram,
  ids: readonly string[],
  alignment: Alignment,
): StateDiagram {
  return arrange(diagram, ids, 2, (rects) => alignedPlaces(rects, alignment));
}

export function distributeStates(
  diagram: StateDiagram,
  ids: readonly string[],
  axis: Axis,
): StateDiagram {
  return arrange(diagram, ids, 3, (rects) => distributedPlaces(rects, axis));
}

function arrange(
  diagram: StateDiagram,
  ids: readonly string[],
  least: number,
  places: (rects: readonly Rect[]) => readonly Point[],
): StateDiagram {
  const chosen = arrangeable(diagram, ids);
  if (chosen.length < least) return diagram;
  const { elements } = layoutStateDiagram(diagram);
  const to = places(chosen.map((id) => elements.get(id)!));
  return moveElements(
    diagram,
    chosen.map((id, i) => ({ id, position: to[i]! })),
  );
}

/** Choosing what holds already is no change. */
export function setDirection(diagram: StateDiagram, direction: Direction): StateDiagram {
  return direction === (diagram.direction ?? 'top-bottom')
    ? diagram
    : setStateDirection(diagram, direction);
}

/** `normal` is stored as no value. */
export function setSpacing(diagram: StateDiagram, spacing: Spacing): StateDiagram {
  if (spacing === (diagram.spacing ?? 'normal')) return diagram;
  return setStateSpacing(diagram, spacing === 'normal' ? undefined : spacing);
}

/** Whether a state has a given position. */
export const isArranged = ({ states }: StateDiagram): boolean => states.some((s) => s.position);
