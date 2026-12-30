// The changes of a state diagram as pure functions. Each returns a new diagram and leaves its input
// unchanged; when nothing changes, e.g. for an unknown id, it returns the diagram it got. An added
// element is the last of its list. None makes a diagram that the reader refuses, or states that lie
// in each other in a circle.

import {
  annotationIds,
  type Direction,
  type Point,
  type Spacing,
  roundPoint,
} from '@gravionlabs/cartouche-format';
import {
  type State,
  type StateDiagram,
  type StateType,
  STATE_TYPES,
  type Transition,
} from './model';

/** A state to add; its type is `state` if not said. */
export type NewState = Omit<State, 'id' | 'type'> & Partial<Pick<State, 'type'>>;
export type NewTransition = Omit<Transition, 'id'>;

/**
 * Fields to set; a field set to `undefined` is removed, unless the element needs it. A state is
 * moved with `moveState` and put into another with `setStateParent`.
 */
export type StateChanges = {
  readonly [K in Exclude<keyof State, 'id' | 'position' | 'parent'>]?: State[K] | undefined;
};
export type TransitionChanges = {
  readonly [K in Exclude<keyof Transition, 'id'>]?: Transition[K] | undefined;
};

/**
 * A state of the type `state` needs a name. A parent has to be a state of that type; it loses its
 * position, and so the added state has none either if others already name it as their parent. A
 * history needs a parent that has none yet.
 */
export function addState(diagram: StateDiagram, fields: NewState): StateDiagram {
  if (fields.type === 'history' && !mayHoldHistory(diagram, fields.parent)) return diagram;
  return appendState(diagram, fields);
}

/**
 * As `addState`, but also a history that lies in no state yet: for pasting, which puts it into one
 * afterwards.
 */
export function appendState(diagram: StateDiagram, fields: NewState): StateDiagram {
  const type = fields.type ?? 'state';
  if (type === 'state' && !fields.name) return diagram;
  const { parent } = fields;
  if (parent && !canHold(diagram, parent)) return diagram;
  const id = newId(diagram, slug(fields.name ?? '') || type);
  const added = changed<State>({ id, type }, fields);
  return withoutPositionsOfParents({ ...diagram, states: [...diagram.states, added] }, parent);
}

/** Whether the state can take a history: it is of the type `state` and has no other history. */
export function mayHoldHistory(
  diagram: StateDiagram,
  parent: string | undefined,
  history?: string,
): boolean {
  if (!parent || !canHold(diagram, parent)) return false;
  return !diagram.states.some(
    (s) => s.type === 'history' && s.parent === parent && s.id !== history,
  );
}

/**
 * The types `changeState` gives the state, in the order of `STATE_TYPES`, its own among them. A
 * pseudostate can become another one that its ways and its place allow; a `state` stays one.
 */
export function allowedStateTypes(diagram: StateDiagram, id: string): readonly StateType[] {
  const state = diagram.states.find((s) => s.id === id);
  if (!state) return [];
  if (state.type === 'state') return ['state'];
  const allowed: Readonly<Record<StateType, () => boolean>> = {
    state: () => false,
    // Nothing leads into a start, and each parent has one.
    initial: () =>
      !diagram.transitions.some((t) => t.to === id) &&
      !diagram.states.some((s) => s !== state && s.type === 'initial' && s.parent === state.parent),
    final: () => !diagram.transitions.some((t) => t.from === id),
    choice: () => true,
    fork: () => true,
    join: () => true,
    history: () => mayHoldHistory(diagram, state.parent, id),
  };
  return STATE_TYPES.filter((type) => type === state.type || allowed[type]());
}

/**
 * A new name keeps the id. A change that would leave a `state` without a name, or give a
 * pseudostate a type that `allowedStateTypes` does not have, changes nothing.
 */
export function changeState(
  diagram: StateDiagram,
  id: string,
  changes: StateChanges,
): StateDiagram {
  const state = diagram.states.find((s) => s.id === id);
  if (!state) return diagram;
  const { type = state.type, ...rest } = changes;
  const retyped = type !== state.type && type !== 'state';
  if (retyped && (state.type !== 'state' || type === 'history')) {
    if (!allowedStateTypes(diagram, id).includes(type)) return diagram;
  }
  // The name of a `state` stays when it is to be removed.
  if (type === 'state' && 'name' in rest && !rest.name) delete rest.name;
  const next = changed(state, { ...rest, type });
  if (next === state || (next.type === 'state' && !next.name)) return diagram;
  return { ...diagram, states: diagram.states.map((s) => (s === state ? next : s)) };
}

/**
 * Moves the state and those in it by the offset `by`. A state that others lie in has no position of
 * its own, so only theirs change. `places` says where states without a position are drawn; one that
 * is neither there nor has a position stays with the automatic layout.
 */
export function moveState(
  diagram: StateDiagram,
  id: string,
  by: Point,
  places: ReadonlyMap<string, Point> = new Map(),
): StateDiagram {
  if (!Number.isFinite(by.x) || !Number.isFinite(by.y)) return diagram;
  const offset = roundPoint(by);
  if (offset.x === 0 && offset.y === 0) return diagram;
  const moved = withStatesInside(diagram, id);
  const parents = new Set(diagram.states.map(({ parent }) => parent));
  const states = diagram.states.map((s) => {
    if (!moved.has(s.id) || parents.has(s.id)) return s;
    const from = s.position ?? places.get(s.id);
    if (!from) return s;
    return changed(s, { position: { x: within(from.x + offset.x), y: within(from.y + offset.y) } });
  });
  return same(states, diagram.states) ? diagram : { ...diagram, states };
}

/**
 * Puts the state into another one, or with `undefined` out of the one it lies in. Its position
 * stays. The new parent has to be a state of the type `state` that is not the state or one in it.
 * A history stays in a state, and goes into none that has a history.
 */
export function setStateParent(
  diagram: StateDiagram,
  id: string,
  parent: string | undefined,
): StateDiagram {
  const state = diagram.states.find((s) => s.id === id);
  if (!state || state.parent === (parent || undefined)) return diagram;
  if (state.type === 'history' && !mayHoldHistory(diagram, parent, id)) return diagram;
  if (parent && (!canHold(diagram, parent) || withStatesInside(diagram, id).has(parent))) {
    return diagram;
  }
  const states = diagram.states.map((s) => (s === state ? changed(s, { parent }) : s));
  return withoutPositionsOfParents({ ...diagram, states }, parent);
}

/** The states that `setStateParent` accepts as the parent of the state, in their order. */
export function allowedStateParents(diagram: StateDiagram, id: string): readonly State[] {
  const state = diagram.states.find((s) => s.id === id);
  if (!state) return [];
  const inside = withStatesInside(diagram, id);
  return diagram.states.filter(
    (s) =>
      s.type === 'state' &&
      !inside.has(s.id) &&
      (state.type !== 'history' || mayHoldHistory(diagram, s.id, id)),
  );
}

/** Removes the state, those in it, and the transitions of them all. */
export function removeState(diagram: StateDiagram, id: string): StateDiagram {
  if (!diagram.states.some((s) => s.id === id)) return diagram;
  const removed = withStatesInside(diagram, id);
  return {
    ...diagram,
    states: diagram.states.filter((s) => !removed.has(s.id)),
    transitions: diagram.transitions.filter((t) => !removed.has(t.from) && !removed.has(t.to)),
  };
}

/** Both ends have to be states of the diagram; none leads into an initial or out of a final one. */
export function addTransition(diagram: StateDiagram, fields: NewTransition): StateDiagram {
  const { from, to } = fields;
  const source = diagram.states.find((s) => s.id === from);
  const target = diagram.states.find((s) => s.id === to);
  if (!source || !target || source.type === 'final' || target.type === 'initial') return diagram;
  const name = [source, target].map((s) => slug(s.name ?? '') || s.type).join('-');
  const added = changed<Transition>({ id: newId(diagram, name), from, to }, fields);
  return { ...diagram, transitions: [...diagram.transitions, added] };
}

/** A new end has to be one that `addTransition` accepts. */
export function changeTransition(
  diagram: StateDiagram,
  id: string,
  changes: TransitionChanges,
): StateDiagram {
  const transition = diagram.transitions.find((t) => t.id === id);
  if (!transition) return diagram;
  const next = changed(transition, changes);
  if (next === transition) return diagram;
  const type = (end: string) => diagram.states.find((s) => s.id === end)?.type;
  if (next.from !== transition.from && (!type(next.from) || type(next.from) === 'final')) {
    return diagram;
  }
  if (next.to !== transition.to && (!type(next.to) || type(next.to) === 'initial')) return diagram;
  return {
    ...diagram,
    transitions: diagram.transitions.map((t) => (t === transition ? next : t)),
  };
}

/** Puts the transition to the place `to` of the list; a place outside the list changes nothing. */
export function moveTransition(diagram: StateDiagram, id: string, to: number): StateDiagram {
  const from = diagram.transitions.findIndex((t) => t.id === id);
  if (from < 0 || from === to || !Number.isInteger(to)) return diagram;
  if (to < 0 || to >= diagram.transitions.length) return diagram;
  const transitions = [...diagram.transitions];
  transitions.splice(to, 0, ...transitions.splice(from, 1));
  return { ...diagram, transitions };
}

export function removeTransition(diagram: StateDiagram, id: string): StateDiagram {
  const transitions = diagram.transitions.filter((t) => t.id !== id);
  return transitions.length === diagram.transitions.length ? diagram : { ...diagram, transitions };
}

/** Leaves the place of every state to the automatic layout. */
export function clearStatePositions(diagram: StateDiagram): StateDiagram {
  const states = diagram.states.map((s) => changed(s, { position: undefined }));
  return same(states, diagram.states) ? diagram : { ...diagram, states };
}

/** `undefined` unsets the direction. */
export function setStateDirection(
  diagram: StateDiagram,
  direction: Direction | undefined,
): StateDiagram {
  return changed(diagram, { direction });
}

/** `undefined` unsets the spacing. */
export function setStateSpacing(diagram: StateDiagram, spacing: Spacing | undefined): StateDiagram {
  return changed(diagram, { spacing });
}

/** Without these an element cannot be read again. */
const REQUIRED: readonly string[] = ['type', 'from', 'to'];

/**
 * The element with the changes, in the form the reader gives it (parse.ts): unset rather than empty,
 * whole numbers. The element itself when that changes nothing.
 */
function changed<T extends object>(element: T, changes: object): T {
  const result: Record<string, unknown> = { ...(element as Record<string, unknown>) };
  let differs = false;
  for (const [key, given] of Object.entries(changes)) {
    if (key === 'id') continue;
    if (REQUIRED.includes(key) && !given) continue;
    const value =
      given === '' ? undefined : key === 'position' && given ? roundPoint(given as Point) : given;
    if (equal(result[key], value)) continue;
    differs = true;
    if (value === undefined) delete result[key];
    else result[key] = value;
  }
  return differs ? (result as T) : element;
}

/** The same content; the only objects among the values are points. */
function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  return (a as Point).x === (b as Point).x && (a as Point).y === (b as Point).y;
}

/** The reader takes safe integers only. */
const within = (value: number): number =>
  Math.min(Number.MAX_SAFE_INTEGER, Math.max(-Number.MAX_SAFE_INTEGER, value));

/** Whether two lists hold the same elements, by identity. */
const same = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a.length === b.length && a.every((item, i) => item === b[i]);

const canHold = ({ states }: StateDiagram, id: string): boolean =>
  states.some((s) => s.id === id && s.type === 'state');

/** The id and those of all states that lie in it, however deep; safe for a circle of parents. */
function withStatesInside({ states }: StateDiagram, id: string): ReadonlySet<string> {
  const found = new Set([id]);
  // A set is iterated including what is added during the loop.
  for (const holder of found) {
    for (const s of states) if (s.parent === holder) found.add(s.id);
  }
  return found;
}

/** A state that others lie in must have no position, so the new parent loses its own. */
function withoutPositionsOfParents(
  diagram: StateDiagram,
  parent: string | undefined,
): StateDiagram {
  const parents = new Set(diagram.states.map((s) => s.parent));
  const states = diagram.states.map((s) =>
    s.id === parent || (s.position && parents.has(s.id)) ? changed(s, { position: undefined }) : s,
  );
  return { ...diagram, states };
}

/** A name as part of an id: lower case, letters and digits of any script, words joined by `-`. */
const slug = (name: string): string =>
  name
    .normalize('NFKD')
    // The accents that NFKD splits off Latin, Greek and Cyrillic letters.
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');

/**
 * `base`, or `base-2`, `base-3` and so on: an id no state or transition has. Ids that are only
 * referred to are taken too, so that a new element does not silently repair a dangling reference.
 */
function newId(diagram: StateDiagram, base: string): string {
  const { states, transitions } = diagram;
  const taken = new Set([
    ...[...states, ...transitions].map(({ id }) => id),
    ...states.map((s) => s.parent),
    ...transitions.flatMap(({ from, to }) => [from, to]),
    ...annotationIds(diagram),
  ]);
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  return id;
}
