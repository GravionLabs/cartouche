// Taking a part of a state diagram over into the same or another one, as pure functions.

import { placesFor, type Point, unionRects } from '@gravionlabs/cartouche-format';
import { addState, addTransition, setStateParent } from './edits';
import { layoutStateDiagram } from './layout';
import { STATE_DIAGRAM_KIND, STATE_DIAGRAM_VERSION, type State, type StateDiagram } from './model';
import { ancestorsOf, nestingOf } from './nesting';
import { coversStates } from './overlaps';

/**
 * The selected states as a diagram of their own, or `undefined` when there are none: the states
 * inside a selected one come with it, and so do the transitions whose two ends are copied. A state
 * whose parent is not copied is in none. Each state without others inside has the place it is drawn
 * at.
 */
export function copyStateElements(
  diagram: StateDiagram,
  ids: readonly string[],
): StateDiagram | undefined {
  const selected = new Set(ids);
  const nesting = nestingOf(diagram.states);
  const states = diagram.states.filter(
    ({ id }) => selected.has(id) || ancestorsOf(nesting, id).some((a) => selected.has(a)),
  );
  if (states.length === 0) return undefined;

  const { elements } = layoutStateDiagram(diagram);
  const copied = new Set(states.map(({ id }) => id));
  return {
    kind: STATE_DIAGRAM_KIND,
    version: STATE_DIAGRAM_VERSION,
    name: diagram.name,
    states: states.map(({ parent: _parent, position: _position, ...state }) => {
      const parent = nesting.parentOf.get(state.id);
      const { x, y } = elements.get(state.id)!;
      return {
        ...state,
        ...(parent !== undefined && copied.has(parent) ? { parent } : {}),
        ...(nesting.childrenOf.has(state.id) ? {} : { position: { x, y } }),
      };
    }),
    transitions: diagram.transitions.filter((t) => copied.has(t.from) && copied.has(t.to)),
  };
}

/**
 * The elements of `copy` added to the diagram under new ids; no element that was there changes.
 * `ids` are those of the added ones.
 *
 * A state is taken for the original of a copied one when it has its id, name and type. The copies
 * then stand beside the originals, and a copy whose parent was not copied joins that of its
 * original. Without originals they stand around `middle`. They get free places as their positions
 * if what is there is then drawn where it was; else the automatic layout places them, as where a
 * position would move states it places.
 */
export function pasteStateElements(
  diagram: StateDiagram,
  copy: StateDiagram,
  middle?: Point,
): { diagram: StateDiagram; ids: readonly string[] } {
  if (copy.states.length === 0) return { diagram, ids: [] };

  const original = ({ id, name, type }: State) =>
    diagram.states.find((s) => s.id === id && s.name === name && s.type === type);
  const originals = copy.states.flatMap((s) => original(s) ?? []);
  const there = nestingOf(diagram.states);
  const own = nestingOf(copy.states);
  const drawn = layoutStateDiagram(diagram).elements;
  const shape = layoutStateDiagram(copy).elements;

  /** The parent of the original of each copied state that joins it. */
  const joined = new Map<string, string>();
  for (const state of own.roots) {
    const source = original(state);
    const parent = source && there.parentOf.get(source.id);
    if (parent !== undefined) joined.set(state.id, parent);
  }
  /** The states that grow with what joins them. */
  const targets = new Set([...joined.values()].flatMap((id) => [id, ...ancestorsOf(there, id)]));

  const block = unionRects(copy.states.map((s) => shape.get(s.id)!));
  const places = placesFor(
    block,
    diagram.states.filter((s) => !targets.has(s.id)).map((s) => drawn.get(s.id)!),
    originals.length > 0 ? unionRects(originals.map((s) => drawn.get(s.id)!)) : undefined,
    middle,
  );

  /** The diagram with the copies, their block at `place`; without one they have no positions. */
  const add = (place: Point | undefined) => {
    let next = diagram;
    const stateIds = new Map<string, string>();
    for (const { id, parent: _parent, position: _position, ...fields } of copy.states) {
      const { x, y } = shape.get(id)!;
      const position = place &&
        !own.childrenOf.has(id) && { x: x + place.x - block.x, y: y + place.y - block.y };
      next = addState(next, { ...fields, ...(position ? { position } : {}) });
      stateIds.set(id, next.states.at(-1)!.id);
    }
    // Only now, as a parent may follow what lies in it.
    for (const { id } of copy.states) {
      const inside = own.parentOf.get(id);
      const parent = inside === undefined ? joined.get(id) : stateIds.get(inside);
      if (parent !== undefined) next = setStateParent(next, stateIds.get(id)!, parent);
    }
    const ids = [...stateIds.values()];
    for (const { id: _, from, to, ...fields } of copy.transitions) {
      const ends = { from: stateIds.get(from), to: stateIds.get(to) };
      if (ends.from === undefined || ends.to === undefined) continue;
      const added = addTransition(next, { ...fields, from: ends.from, to: ends.to });
      if (added === next) continue;
      next = added;
      ids.push(next.transitions.at(-1)!.id);
    }
    return { diagram: next, ids };
  };

  /** Whether all that was there is drawn where it was, but for the states that have grown. */
  const unmoved = (next: StateDiagram): boolean => {
    const after = layoutStateDiagram(next).elements;
    return diagram.states.every(({ id }) => {
      if (targets.has(id)) return true;
      const [a, b] = [drawn.get(id)!, after.get(id)!];
      return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
    });
  };

  for (const place of places) {
    const result = add(place);
    if (unmoved(result.diagram) && !coversStates(diagram, result.diagram)) return result;
  }
  return add(undefined);
}
