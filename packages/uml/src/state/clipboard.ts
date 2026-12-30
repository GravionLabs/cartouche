// Taking a part of a state diagram over into the same or another one, as pure functions.

import {
  type Point,
  copyNested,
  type NestedPasting,
  type PastedPart,
  pasteNested,
} from '@gravionlabs/cartouche-format';
import { addTransition, appendState, moveState, removeState, setStateParent } from './edits';
import { layoutStateDiagram } from './layout';
import { STATE_DIAGRAM_KIND, STATE_DIAGRAM_VERSION, type State, type StateDiagram } from './model';

/**
 * The selected states as a diagram of their own, or `undefined` when there are none: the states
 * inside a selected one come with it, and so do the transitions whose two ends are copied; see
 * {@link copyNested}. A history whose state is not copied still names it, so that pasting can put
 * it back there.
 */
export function copyStateElements(
  diagram: StateDiagram,
  ids: readonly string[],
): StateDiagram | undefined {
  const states = copyNested(diagram.states, layoutStateDiagram(diagram).elements, ids);
  if (!states) return undefined;
  const copied = new Set(states.map(({ id }) => id));
  return {
    kind: STATE_DIAGRAM_KIND,
    version: STATE_DIAGRAM_VERSION,
    name: diagram.name,
    states: states.map((state) => {
      if (state.type !== 'history' || state.parent !== undefined) return state;
      const parent = diagram.states.find((s) => s.id === state.id)?.parent;
      return parent === undefined ? state : { ...state, parent };
    }),
    transitions: diagram.transitions.filter((t) => copied.has(t.from) && copied.has(t.to)),
  };
}

const PASTING: NestedPasting<StateDiagram, State> = {
  elements: ({ states }) => states,
  rects: (diagram) => layoutStateDiagram(diagram).elements,
  isOriginal: (state, { name, type }) => state.name === name && state.type === type,
  // The edit gives an id of its own.
  add: appendState,
  setParent: setStateParent,
  addLines: (diagram, copy, idOf) => {
    let next = diagram;
    const lineIds = new Map<string, string>();
    for (const { id, from, to, ...fields } of copy.transitions) {
      const ends = { from: idOf.get(from), to: idOf.get(to) };
      if (ends.from === undefined || ends.to === undefined) continue;
      const added = addTransition(next, { ...fields, from: ends.from, to: ends.to });
      if (added === next) continue;
      next = added;
      lineIds.set(id, next.transitions.at(-1)!.id);
    }
    return { diagram: next, lineIds };
  },
};

/**
 * The elements of `copy` added to the diagram under new ids; see {@link pasteNested}. A state is
 * taken for the original of a copied one when it has its id, name and type. A history goes back into
 * the state it was copied from if nothing else took it in; where that state is gone or has a
 * history, the history and its transitions are left out.
 */
export function pasteStateElements(
  diagram: StateDiagram,
  copy: StateDiagram,
  middle?: Point,
): PastedPart<StateDiagram> & { added: StateDiagram } {
  const pasted = pasteNested(PASTING, diagram, copy, middle);
  // The added states come in the order of the copied ones, before the transitions.
  const originals = new Map(copy.states.map((state, i) => [pasted.ids[i]!, state]));
  let next = pasted.diagram;
  for (const [id, original] of originals) {
    const added = next.states.find((s) => s.id === id);
    if (added?.type !== 'history' || added.parent !== undefined) continue;
    const back = original.parent === undefined ? next : setStateParent(next, id, original.parent);
    if (back === next) {
      next = removeState(next, id);
    } else {
      // Where it was in that state, not where the others of the copy went. A text that was not
      // copied here may give no place.
      const to = original.position;
      const from = added.position;
      next = to && from ? moveState(back, id, { x: to.x - from.x, y: to.y - from.y }) : back;
    }
  }
  const left = new Set([...next.states, ...next.transitions].map(({ id }) => id));
  const ids = pasted.ids.filter((id) => left.has(id));
  // Nothing added is no change.
  if (ids.length === 0) {
    return { diagram, ids, idOf: new Map(), added: { ...copy, states: [], transitions: [] } };
  }
  const kept = new Set([...originals].flatMap(([id, state]) => (left.has(id) ? [state] : [])));
  const idOf = new Map([...pasted.idOf].filter(([, id]) => left.has(id)));
  return {
    diagram: next,
    ids,
    idOf,
    added: { ...copy, states: copy.states.filter((s) => kept.has(s)) },
  };
}
