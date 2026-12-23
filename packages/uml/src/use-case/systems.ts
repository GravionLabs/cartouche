import type { UseCaseElement } from './model';

/**
 * The ids that use cases name as their `parent`. A system among them has no position of its own: its
 * place and size follow from the use cases in it.
 */
export function parentsOfUseCases(elements: readonly UseCaseElement[]): ReadonlySet<string> {
  return new Set(
    elements.flatMap(({ type, parent }) => (type === 'use-case' && parent ? [parent] : [])),
  );
}

/**
 * Each system with the use cases that lie in it, in the order of the elements. A `parent` that is no
 * system, or one of an element that is no use case, puts nothing into a system.
 */
export function systemsOf(
  elements: readonly UseCaseElement[],
): ReadonlyMap<UseCaseElement, readonly UseCaseElement[]> {
  return new Map(
    elements
      .filter(({ type }) => type === 'system')
      .map((system) => [
        system,
        elements.filter(({ type, parent }) => type === 'use-case' && parent === system.id),
      ]),
  );
}
