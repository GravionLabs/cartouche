import type { DiagramKind } from './kind';

/** The kinds of a program. */
export interface KindRegistry {
  get(id: string): DiagramKind<unknown> | undefined;
  /** In the order they were registered. */
  all(): readonly DiagramKind<unknown>[];
}

/**
 * This is where the type of the model of each kind is given up (ADR 0003): a model is only ever
 * handed back to the kind that made it.
 *
 * @throws Error when two kinds have the same id.
 */
export function createKindRegistry(kinds: readonly DiagramKind<unknown>[]): KindRegistry {
  const byId = new Map<string, DiagramKind<unknown>>();
  for (const kind of kinds) {
    if (byId.has(kind.id)) throw new Error(`The kind "${kind.id}" is registered twice`);
    byId.set(kind.id, kind);
  }
  const all = Object.freeze([...byId.values()]);
  return { get: (id) => byId.get(id), all: () => all };
}
