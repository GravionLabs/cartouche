import type { State } from './model';

/** Which states lie in which. */
export interface Nesting {
  /**
   * The state a state lies in. None for a `parent` that does not exist, and for the states of a
   * circle, which such a diagram may have and still be opened.
   */
  readonly parentOf: ReadonlyMap<string, string>;
  /** The states right inside each state that holds some, in the order of the diagram. */
  readonly childrenOf: ReadonlyMap<string, readonly State[]>;
  /** The states that lie in no other. */
  readonly roots: readonly State[];
}

export function nestingOf(states: readonly State[]): Nesting {
  const byId = new Map(states.map((state) => [state.id, state]));
  const parentOf = new Map<string, string>();
  for (const { id, parent } of states) {
    const seen = new Set<string>();
    let at = parent;
    while (at !== undefined && at !== id && byId.has(at) && !seen.has(at)) {
      seen.add(at);
      at = byId.get(at)!.parent;
    }
    if (parent !== undefined && byId.has(parent) && at !== id) parentOf.set(id, parent);
  }

  const childrenOf = new Map<string, State[]>();
  const roots: State[] = [];
  for (const state of states) {
    const parent = parentOf.get(state.id);
    if (parent === undefined) roots.push(state);
    else if (childrenOf.has(parent)) childrenOf.get(parent)!.push(state);
    else childrenOf.set(parent, [state]);
  }
  return { parentOf, childrenOf, roots };
}

/** The states a state lies in, the nearest first. */
export function ancestorsOf({ parentOf }: Nesting, id: string): string[] {
  const ancestors: string[] = [];
  for (let at = parentOf.get(id); at !== undefined; at = parentOf.get(at)) ancestors.push(at);
  return ancestors;
}
