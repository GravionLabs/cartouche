// What the gestures on the canvas do to a state diagram; each is one call of `DocumentStore.apply`.
import {
  addState,
  addTransition,
  allowedStateParents,
  changeState,
  changeTransition,
  layoutStateDiagram,
  mayHoldHistory,
  moveState,
  removeState,
  removeTransition,
  setStateDirection,
  setStateParent,
  setStateSpacing,
  STATE_PADDING,
  stateSize,
  type State,
  type StateDiagram,
  type StateType,
  parseTransitionLine,
  type Transition,
  transitionText,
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
import {
  addedAt,
  addedBeside,
  arrangeableIn,
  arrangingMoves,
  insertedAt,
  changingParentOf,
  droppedElements,
  dropTargetOf,
  holdersOf as holdersIn,
  movedInDiagram,
  type NestedKind,
  type NextOffer,
  nextOfferOf,
  outermostOf,
  parentChangeTextOf,
  parentsFor,
  putIntoParent,
} from '../nested-changes';
import { stateName } from './state-texts';

/** The ids of the states that others lie in; none of a circle of parents, as in layout and SVG. */
export const holdersOf = ({ states }: StateDiagram): ReadonlySet<string> => holdersIn(states);

/** How states lie in each other. */
export const STATE_NESTING: NestedKind<StateDiagram, State> = {
  elements: ({ states }) => states,
  withElements: (diagram, states) => ({ ...diagram, states }),
  rects: (diagram) => layoutStateDiagram(diagram).elements,
  spacing: ({ spacing }) => spacing,
  mayHold: ({ type }) => type === 'state',
  // A history stays in a state, and each state has one at most.
  allowedParents: (diagram, ids) => {
    const [history, other] = diagram.states.filter(
      (s) => s.type === 'history' && ids.includes(s.id),
    );
    if (!history) return diagram.states;
    return other ? [] : allowedStateParents(diagram, history.id);
  },
  mayLeave: ({ type }) => type !== 'history',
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

/** The types a transition can lead to in a new state, the most common one first. */
export const NEXT_TYPES = [
  'state',
  'choice',
  'fork',
  'final',
] as const satisfies readonly StateType[];
export type NextType = (typeof NEXT_TYPES)[number];

/** The state to add at the end of a transition that was let go where nothing is. */
export interface NextState {
  /** Where the transition begins. */
  readonly sourceId: string;
  readonly type: NextType;
  /** Where the pointer let go: the middle of the state. */
  readonly at: Point;
  /** The gap of the grid the state goes on; unset without snapping. */
  readonly gap?: number;
}

/** Whether a transition let go there gets the menu; see {@link nextOfferOf}. */
export function nextStateOffer(
  diagram: StateDiagram,
  line: Pick<NextState, 'sourceId' | 'at'>,
): NextOffer {
  const holders = holdersOf(diagram);
  const source = diagram.states.find((s) => s.id === line.sourceId);
  return nextOfferOf(
    STATE_NESTING,
    diagram,
    line,
    ({ id }) => holders.has(id),
    source?.type === 'final' ? 'nothing leads out of an end' : undefined,
  );
}

/** A new state where a transition was let go, with the transition to it; see {@link addedAt}. */
export function addNextState(
  diagram: StateDiagram,
  next: NextState,
): { diagram: StateDiagram; id?: string } {
  if (!nextStateOffer(diagram, next).menu) return { diagram };
  return addedAt(STATE_NESTING, diagram, next, (pinned) => {
    const { diagram: added, id } = addNewState(pinned, next.type);
    if (id === undefined) return { diagram: pinned };
    const related = relate(added, { sourceId: next.sourceId, targetId: id });
    return related.id === undefined ? { diagram: pinned } : { diagram: related.diagram, id };
  });
}

/** The types a state inserted into a transition can have: an end has nothing after it. */
export const INSERT_TYPES = NEXT_TYPES.filter((type) => type !== 'final');
export type InsertType = Exclude<NextType, 'final'>;

/** The state to insert into a transition. */
export interface InsertedState {
  readonly type: InsertType;
  /** The middle of the line. */
  readonly at: Point;
  /** The gap of the grid the state goes on; unset without snapping. */
  readonly gap?: number;
}

/**
 * A new state in a transition, in the parent both ends lie in: the transition leads to it, keeping
 * all else, and a new one leads from it to the old target. See {@link insertedAt}.
 */
export function insertState(
  diagram: StateDiagram,
  transitionId: string,
  { type, at, gap }: InsertedState,
): { diagram: StateDiagram; id?: string } {
  const transition = diagram.transitions.find((t) => t.id === transitionId);
  if (!transition) return { diagram };
  const place = { ends: [transition.from, transition.to] as const, at, gap };
  return insertedAt(STATE_NESTING, diagram, place, (next, parent) => {
    const { diagram: added, id } = addNewState(next, type, parent);
    if (id === undefined) return { diagram: next };
    const led = changeTransition(added, transitionId, { to: id });
    const joined = relate(led, { sourceId: id, targetId: transition.to });
    return led === added || joined.id === undefined
      ? { diagram: next }
      : { diagram: joined.diagram, id };
  });
}

/**
 * Whether a new transition is expected to have a text: one out of a state or a choice. One out of a
 * start or a bar is taken without a trigger or guard.
 */
export function expectsText({ states, transitions }: StateDiagram, id: string): boolean {
  const from = transitions.find((t) => t.id === id)?.from;
  return states.some((s) => s.id === from && (s.type === 'state' || s.type === 'choice'));
}

/** A transition whose end was dragged to another state. */
export function moveTransitionEnd(
  diagram: StateDiagram,
  { id, sourceId, targetId }: CanvasRelink,
): StateDiagram {
  return changeTransition(diagram, id, { from: sourceId, to: targetId });
}

/** A new state, with a name no state has, or a pseudostate. */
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

/** The start of an empty diagram. */
export const addStartState = (diagram: StateDiagram) => addNewState(diagram, 'initial');

/** Why no history can be added into what is selected; `undefined` when one can. */
export function historyRefusal(diagram: StateDiagram, ids: readonly string[]): string | undefined {
  const [id, ...more] = ids;
  if (id === undefined) return 'select a state first';
  if (more.length > 0) return 'select one state only';
  if (mayHoldHistory(diagram, id)) return undefined;
  return diagram.states.some((s) => s.id === id && s.type === 'state')
    ? 'the state has a history already'
    : 'only a state can hold a history';
}

/**
 * A new history in the state. One that had nothing inside and a given place keeps it: the history
 * stands where the first state in it goes.
 */
export function addHistory(
  diagram: StateDiagram,
  parent: string,
): { diagram: StateDiagram; id?: string } {
  const added = addNewState(diagram, 'history', parent);
  const holder = diagram.states.find((s) => s.id === parent);
  if (added.id === undefined || !holder?.position || holdersOf(diagram).has(parent)) return added;
  const first = STATE_NESTING.firstPlace(holder);
  const to = { x: holder.position.x + first.x, y: holder.position.y + first.y };
  const origin = new Map([[added.id, { x: 0, y: 0 }]]);
  return { diagram: moveState(added.diagram, added.id, to, origin), id: added.id };
}

/** The text a transition starts to be typed as: a way out of a choice starts with its guard. */
export function emptyLine({ states }: StateDiagram, { from }: Transition): string {
  return states.some((s) => s.id === from && s.type === 'choice') ? '[]' : '';
}

/** Whether nothing leads out of the state. */
export const isEnd = ({ states }: StateDiagram, id: string): boolean =>
  states.some((s) => s.id === id && s.type === 'final');

/**
 * The next state after another one, in the same parent, with the transition to it; from an end
 * without one. See {@link addedBeside}.
 */
export const addStateAfter = (
  diagram: StateDiagram,
  sourceId: string,
  type: NextType = 'state',
): { diagram: StateDiagram; id?: string } =>
  addedBeside(
    STATE_NESTING,
    diagram,
    sourceId,
    (next, parent) => {
      const { diagram: added, id } = addNewState(next, type, parent);
      if (id === undefined) return { diagram: next };
      // Refused from an end, which leaves the diagram as it is.
      return { diagram: relate(added, { sourceId, targetId: id }).diagram, id };
    },
    diagram.direction ?? 'top-bottom',
  );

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

/** The transition whose line `trigger [guard] / action` is another than `line`. */
function retyped(diagram: StateDiagram, id: string, line: string): Transition | undefined {
  const transition = diagram.transitions.find((t) => t.id === id);
  if (!transition || line === transitionText(transition)) return undefined;
  // The start of a text that was left as it is says nothing.
  const untouched = !transitionText(transition) && line === emptyLine(diagram, transition);
  return untouched ? undefined : transition;
}

/** Why the line typed for a transition cannot be read; nothing for the line it has already. */
export function transitionLineError(
  diagram: StateDiagram,
  id: string,
  line: string,
): string | undefined {
  if (!retyped(diagram, id, line)) return undefined;
  const read = parseTransitionLine(line);
  return 'error' in read ? read.error : undefined;
}

/** Sets trigger, guard and action of a transition from its line; one that cannot be read does not. */
export function changeTransitionLine(
  diagram: StateDiagram,
  id: string,
  line: string,
): StateDiagram {
  if (!retyped(diagram, id, line)) return diagram;
  const read = parseTransitionLine(line);
  return 'error' in read ? diagram : changeTransition(diagram, id, read.parts);
}
