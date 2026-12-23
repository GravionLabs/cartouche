// What the gestures on the canvas do to a state diagram; each is one call of `DocumentStore.apply`.
import {
  addState,
  addTransition,
  changeState,
  changeTransition,
  coversStates,
  layoutStateDiagram,
  nestingOf,
  removeState,
  removeTransition,
  setStateDirection,
  setStateSpacing,
  stateAncestorsOf,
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
} from '@gravionlabs/cartouche-format';
import type { CanvasLink, CanvasMove, CanvasRelink } from '../../canvas/canvas-model';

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
