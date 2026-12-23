// What the gestures on the canvas do to a state diagram; each is one call of `DocumentStore.apply`.
import {
  addState,
  addTransition,
  changeState,
  changeTransition,
  layoutStateDiagram,
  removeState,
  removeTransition,
  setStateDirection,
  setStateSpacing,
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
  type Point,
  type Rect,
  type Spacing,
} from '@gravionlabs/cartouche-format';
import type { CanvasLink, CanvasMove, CanvasRelink } from '../../canvas/canvas-model';

/** The ids of the states that others lie in. */
export function holdersOf({ states }: StateDiagram): ReadonlySet<string> {
  const ids = new Set(states.map(({ id }) => id));
  return new Set(
    states.flatMap(({ parent }) => (parent !== undefined && ids.has(parent) ? [parent] : [])),
  );
}

/** The ids of the states the state lies in, the nearest first; safe for a circle of parents. */
export function ancestorsOf({ states }: StateDiagram, id: string): readonly string[] {
  const parents = new Map(states.map((s) => [s.id, s.parent]));
  const found: string[] = [];
  for (let at = parents.get(id); at !== undefined && parents.has(at); at = parents.get(at)) {
    if (at === id || found.includes(at)) break;
    found.push(at);
  }
  return found;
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
  return place(diagram, (state) => {
    if (holders.has(state.id)) return undefined;
    const own = moved.get(state.id);
    if (own) return own;
    const rect = elements.get(state.id)!;
    const holder = ancestorsOf(diagram, state.id).find((id) => moved.has(id));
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
): { diagram: StateDiagram; id?: string } {
  let name: string | undefined;
  if (type === 'state') {
    const names = new Set(diagram.states.map((s) => s.name));
    name = 'State';
    for (let n = 2; names.has(name); n++) name = `State${n}`;
  }
  const next = addState(diagram, name === undefined ? { type } : { type, name });
  return next === diagram ? { diagram } : { diagram: next, id: next.states.at(-1)?.id };
}

/** Nothing changes for an empty name of a state; a start or end may lose its name. */
export function renameState(diagram: StateDiagram, id: string, name: string): StateDiagram {
  return changeState(diagram, id, { name: name.trim() || undefined });
}

/** The selected states that have a position of their own, which those with others inside have not. */
export function placeable(diagram: StateDiagram, ids: readonly string[]): readonly string[] {
  const holders = holdersOf(diagram);
  const chosen = new Set(ids);
  return diagram.states.flatMap(({ id }) => (chosen.has(id) && !holders.has(id) ? [id] : []));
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
  const chosen = placeable(diagram, ids);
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
