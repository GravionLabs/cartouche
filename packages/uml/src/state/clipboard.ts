// Taking a part of a state diagram over into the same or another one, as pure functions.

import type { Point } from '@gravionlabs/cartouche-format';
import { copyNested, type NestedPasting, pasteNested } from '../nested/clipboard';
import { addState, addTransition, setStateParent } from './edits';
import { layoutStateDiagram } from './layout';
import { STATE_DIAGRAM_KIND, STATE_DIAGRAM_VERSION, type State, type StateDiagram } from './model';

/**
 * The selected states as a diagram of their own, or `undefined` when there are none: the states
 * inside a selected one come with it, and so do the transitions whose two ends are copied; see
 * {@link copyNested}.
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
    states,
    transitions: diagram.transitions.filter((t) => copied.has(t.from) && copied.has(t.to)),
  };
}

const PASTING: NestedPasting<StateDiagram, State> = {
  elements: ({ states }) => states,
  rects: (diagram) => layoutStateDiagram(diagram).elements,
  isOriginal: (state, { name, type }) => state.name === name && state.type === type,
  // The edit gives an id of its own.
  add: addState,
  setParent: setStateParent,
  addLines: (diagram, copy, idOf) => {
    let next = diagram;
    const ids: string[] = [];
    for (const { id: _, from, to, ...fields } of copy.transitions) {
      const ends = { from: idOf.get(from), to: idOf.get(to) };
      if (ends.from === undefined || ends.to === undefined) continue;
      const added = addTransition(next, { ...fields, from: ends.from, to: ends.to });
      if (added === next) continue;
      next = added;
      ids.push(next.transitions.at(-1)!.id);
    }
    return { diagram: next, ids };
  },
};

/**
 * The elements of `copy` added to the diagram under new ids; see {@link pasteNested}. A state is
 * taken for the original of a copied one when it has its id, name and type.
 */
export function pasteStateElements(
  diagram: StateDiagram,
  copy: StateDiagram,
  middle?: Point,
): { diagram: StateDiagram; ids: readonly string[] } {
  return pasteNested(PASTING, diagram, copy, middle);
}
