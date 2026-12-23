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
