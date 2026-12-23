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
} from '@gravionlabs/cartouche-format';
import type { CanvasLink, CanvasMove, CanvasRelink } from '../../canvas/canvas-model';
import {
  arrangeableIn,
  arrangingMoves,
  changingParentOf,
  droppedElements,
  dropTargetOf,
  holdersOf as holdersIn,
  movedInDiagram,
  type NestedKind,
  outermostOf,
  parentChangeTextOf,
  parentsFor,
  placeElements,
  putIntoParent,
} from '../nested-changes';
import { stateName } from './state-texts';

/** The ids of the states that others lie in; none of a circle of parents, as in layout and SVG. */
export const holdersOf = ({ states }: StateDiagram): ReadonlySet<string> => holdersIn(states);

const withStates = (diagram: StateDiagram, states: readonly State[]): StateDiagram =>
  states === diagram.states ? diagram : { ...diagram, states };

/** How states lie in each other. */
export const STATE_NESTING: NestedKind<StateDiagram, State> = {
  elements: ({ states }) => states,
  withElements: (diagram, states) => ({ ...diagram, states }),
  rects: (diagram) => layoutStateDiagram(diagram).elements,
  spacing: ({ spacing }) => spacing,
  mayHold: ({ type }) => type === 'state',
  setParent: setStateParent,
  move: (diagram, id, by) => moveState(diagram, id, by),
  firstPlace: (state) => ({
    x: STATE_PADDING,
    y: stateSize(state, true).height + STATE_PADDING,
  }),
  nameOf: stateName,
};

/** Stores where states were moved to, with those inside them. */
export const moveElements = (diagram: StateDiagram, moves: readonly CanvasMove[]): StateDiagram =>
  movedInDiagram(STATE_NESTING, diagram, moves);

/** Stores a drag; see {@link droppedElements}. */
export const dropElements = (diagram: StateDiagram, moves: readonly CanvasMove[]): StateDiagram =>
  droppedElements(STATE_NESTING, diagram, moves).diagram;

/** The states among `ids` that are in no other of them; see {@link outermostOf}. */
export const outermost = ({ states }: StateDiagram, ids: readonly string[]): readonly string[] =>
  outermostOf(states, ids);

/** The states that can take these: of the type `state`, and neither one of them nor in one. */
export const possibleParents = (diagram: StateDiagram, ids: readonly string[]): readonly State[] =>
  parentsFor(STATE_NESTING, diagram, ids);

export const dropTarget = (
  diagram: StateDiagram,
  ids: readonly string[],
  at: Point,
): string | undefined => dropTargetOf(STATE_NESTING, diagram, ids, at);

export const changingParent = (
  diagram: StateDiagram,
  ids: readonly string[],
  parent: string | undefined,
): readonly string[] => changingParentOf(STATE_NESTING, diagram, ids, parent);

/** Puts the states into `parent`, or out of all; see {@link putIntoParent}. */
export const putInto = (
  diagram: StateDiagram,
  ids: readonly string[],
  parent: string | undefined,
): StateDiagram => putIntoParent(STATE_NESTING, diagram, ids, parent);

export const parentChangeText = (
  diagram: StateDiagram,
  ids: readonly string[],
  parent: string | undefined,
): string | undefined => parentChangeTextOf(STATE_NESTING, diagram, ids, parent);

/** The diagram with the positions `at` gives; a state without one keeps what it has. */
const place = (diagram: StateDiagram, at: (state: State) => Point | undefined): StateDiagram =>
  withStates(diagram, placeElements(diagram.states, at));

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

/** The selected states that can be aligned and distributed; see {@link arrangeableIn}. */
export const arrangeable = ({ states }: StateDiagram, ids: readonly string[]): readonly string[] =>
  arrangeableIn(states, ids);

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
  const { elements } = layoutStateDiagram(diagram);
  return moveElements(diagram, arrangingMoves(diagram.states, elements, ids, least, places));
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
