// What may lie in what, what a relation may connect and which relations may not run in a circle;
// the findings and the edits share it.

import type { UseCaseElementType, UseCaseRelation, UseCaseRelationKind } from './model';

/** Only a use case lies in another element, and only in a system. */
export const mayLieIn = (type: UseCaseElementType, parent: UseCaseElementType): boolean =>
  type === 'use-case' && parent === 'system';

/**
 * Whether an element of this type may be at an end of a relation of this kind, whatever is at the
 * other one. A system has no relations.
 */
export const fitsEnd = (kind: UseCaseRelationKind, type: UseCaseElementType): boolean =>
  type !== 'system' && (type === 'use-case' || (kind !== 'include' && kind !== 'extend'));

/**
 * Whether a relation of this kind may connect elements of these types, each of which fits an end:
 * `association` an actor and a use case, `generalization` two of the same type.
 */
export const fitsPair = (
  kind: UseCaseRelationKind,
  from: UseCaseElementType,
  to: UseCaseElementType,
): boolean =>
  fitsEnd(kind, from) &&
  fitsEnd(kind, to) &&
  (kind === 'association' ? from !== to : kind !== 'generalization' || from === to);

/** The kinds whose relations may not lead back to where they started. */
export const isAcyclic = (kind: UseCaseRelationKind): kind is 'include' | 'generalization' =>
  kind === 'include' || kind === 'generalization';

/** The ids each element leads to by the relations of the kind; one with itself does not count. */
export function successors(
  relations: readonly UseCaseRelation[],
  kind: UseCaseRelationKind,
): ReadonlyMap<string, readonly string[]> {
  const result = new Map<string, string[]>();
  for (const r of relations) {
    if (r.kind !== kind || r.from === r.to) continue;
    const next = result.get(r.from);
    if (next) next.push(r.to);
    else result.set(r.from, [r.to]);
  }
  return result;
}

/** A shortest way from `start` to `goal`, both included; `undefined` when there is none. */
export function wayBetween(
  next: ReadonlyMap<string, readonly string[]>,
  start: string,
  goal: string,
): readonly string[] | undefined {
  const cameFrom = new Map<string, string | undefined>([[start, undefined]]);
  // A map is iterated including what is added during the loop.
  for (const [at] of cameFrom) {
    if (at === goal) {
      const way: string[] = [];
      for (let id: string | undefined = at; id !== undefined; id = cameFrom.get(id)) way.push(id);
      return way.reverse();
    }
    for (const to of next.get(at) ?? []) if (!cameFrom.has(to)) cameFrom.set(to, at);
  }
  return undefined;
}
