import { nestingOf } from '@gravionlabs/cartouche-format';
import { count, sentence } from '@gravionlabs/cartouche-drawing';
import type { UseCaseDiagram, UseCaseElement, UseCaseRelation, UseCaseRelationKind } from './model';
import { inSystems } from './systems';

const VERBS: Record<UseCaseRelationKind, string> = {
  association: 'is associated with',
  include: 'includes',
  extend: 'extends',
  generalization: 'is a special case of',
};

const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/**
 * What the diagram shows: in one sentence how much is there, then one for each system that says what
 * lies in it, one for each actor that says what it takes part in, and one for each other relation. A
 * relation that names an element that does not exist is not there.
 */
export function describeUseCaseDiagram({ elements, relations }: UseCaseDiagram): string {
  const byId = new Map(elements.map((element) => [element.id, element]));
  const drawn = relations.filter(({ from, to }) => byId.has(from) && byId.has(to));
  const numberOf = (type: UseCaseElement['type']) =>
    elements.filter((element) => element.type === type).length;
  const summary =
    sentence(
      [
        listed(
          [
            count(numberOf('actor'), 'actor'),
            count(numberOf('use-case'), 'use case'),
            count(drawn.length, 'relation'),
          ].filter(Boolean),
        ),
      ],
      count(numberOf('system'), 'system'),
    ) ?? 'An empty use case diagram.';

  const { childrenOf } = nestingOf(inSystems(elements));
  const inside = elements.flatMap(({ id, name }) => {
    const children = childrenOf.get(id);
    return children ? [`In ${name}: ${listed(children.map((child) => child.name))}.`] : [];
  });

  /** The actor and the use case of an association between the two, whichever way it leads. */
  const takingPart = ({ kind, from, to }: UseCaseRelation) => {
    const ends = [byId.get(from)!, byId.get(to)!];
    const actor = ends.find((e) => e.type === 'actor');
    const useCase = ends.find((e) => e.type === 'use-case');
    return kind === 'association' && actor && useCase ? { actor, useCase } : undefined;
  };
  const parts = drawn.flatMap((relation) => takingPart(relation) ?? []);
  const actors = elements.flatMap((element) => {
    const names = new Set(
      parts.filter(({ actor }) => actor === element).map(({ useCase }) => useCase.name),
    );
    return names.size > 0 ? [`${element.name} takes part in ${listed([...names])}.`] : [];
  });
  const others = drawn
    .filter((relation) => !takingPart(relation))
    .map(({ kind, from, to }) => `${byId.get(from)!.name} ${VERBS[kind]} ${byId.get(to)!.name}.`);
  return [summary, ...inside, ...actors, ...others].join(' ').replace(/\s+/g, ' ').trim();
}
