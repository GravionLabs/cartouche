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
 * The elements with a `parent` only where it is one that the format means: of a use case, and the id
 * of a system. Such a diagram may say otherwise and still be opened.
 */
export function inSystems(elements: readonly UseCaseElement[]): readonly UseCaseElement[] {
  const systems = new Set(elements.filter((e) => e.type === 'system').map((e) => e.id));
  return elements.map((element) => {
    const { parent, ...rest } = element;
    if (parent === undefined || (element.type === 'use-case' && systems.has(parent))) {
      return element;
    }
    return rest;
  });
}
