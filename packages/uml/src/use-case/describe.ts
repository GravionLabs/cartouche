import { count, sentence } from '@gravionlabs/cartouche-drawing';
import type { UseCaseDiagram, UseCaseElementType, UseCaseRelationKind } from './model';
import { systemsOf } from './systems';

const VERBS: Record<UseCaseRelationKind, string> = {
  association: 'is associated with',
  include: 'includes',
  extend: 'extends',
  generalization: 'is a',
};

const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/**
 * What the diagram shows: in one sentence how much is there, then one for each system with use cases
 * that names them, and one for each relation. A relation that names an element that does not exist is
 * not there.
 */
export function describeUseCaseDiagram({ elements, relations }: UseCaseDiagram): string {
  const byId = new Map(elements.map((element) => [element.id, element]));
  const drawn = relations.filter(({ from, to }) => byId.has(from) && byId.has(to));
  const numberOf = (type: UseCaseElementType) =>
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
  const inside = [...systemsOf(elements)].flatMap(([system, useCases]) =>
    useCases.length > 0
      ? [`In ${system.name}: ${listed(useCases.map((useCase) => useCase.name))}.`]
      : [],
  );
  const connections = drawn.map(
    ({ kind, from, to }) => `${byId.get(from)!.name} ${VERBS[kind]} ${byId.get(to)!.name}.`,
  );
  return [summary, ...inside, ...connections].join(' ').replace(/\s+/g, ' ').trim();
}
