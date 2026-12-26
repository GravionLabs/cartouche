import { nestingOf } from '@gravionlabs/cartouche-format';
import { count, sentence } from '@gravionlabs/cartouche-drawing';
import type { ComponentDiagram, ComponentElement, ComponentRelationKind } from './model';

const VERBS: Record<ComponentRelationKind, string> = {
  provides: 'provides',
  requires: 'requires',
  'depends-on': 'depends on',
};

const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/**
 * What the diagram shows: in one sentence how much is there, then one for each element with others
 * inside that says what lies in it, and one for each relation. A relation that names an element that
 * does not exist is not there.
 */
export function describeComponentDiagram({ elements, relations }: ComponentDiagram): string {
  const byId = new Map(elements.map((element) => [element.id, element]));
  const drawn = relations.filter(({ from, to }) => byId.has(from) && byId.has(to));
  const numberOf = (type: ComponentElement['type']) =>
    elements.filter((element) => element.type === type).length;
  const summary =
    sentence(
      [
        listed(
          [
            count(numberOf('component'), 'component'),
            count(numberOf('interface'), 'interface'),
            count(drawn.length, 'relation'),
          ].filter(Boolean),
        ),
      ],
      count(numberOf('package'), 'package'),
    ) ?? 'An empty component diagram.';
  const { childrenOf } = nestingOf(elements);
  const inside = elements.flatMap(({ id, name }) => {
    const children = childrenOf.get(id);
    return children ? [`In ${name}: ${listed(children.map((child) => child.name))}.`] : [];
  });
  const connections = drawn.map(
    ({ kind, from, to }) => `${byId.get(from)!.name} ${VERBS[kind]} ${byId.get(to)!.name}.`,
  );
  return [summary, ...inside, ...connections].join(' ').replace(/\s+/g, ' ').trim();
}
