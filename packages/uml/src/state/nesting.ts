// States that lie in others: the shared nesting, with a `State` as the element.

import { type Nesting as NestingOf, nestingOf } from '@gravionlabs/cartouche-format';
import type { State } from './model';

export { ancestorsOf, nestingOf } from '@gravionlabs/cartouche-format';

/** Which states lie in which. */
export type Nesting<T extends State = State> = NestingOf<T>;

/**
 * The state each state is written in by the exporters. A `parent` that names no state of the type
 * `state`, or a state that lies in itself over its parents, is none.
 */
export function parentsShown(states: readonly State[]): ReadonlyMap<string, string> {
  const byId = new Map(states.map((state) => [state.id, state]));
  return nestingOf(
    states.map((state) =>
      state.parent !== undefined && byId.get(state.parent)?.type !== 'state'
        ? { ...state, parent: undefined }
        : state,
    ),
  ).parentOf;
}
