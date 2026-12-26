import { count, sentence } from '@gravionlabs/cartouche-drawing';
import { nestingOf } from '@gravionlabs/cartouche-format';
import type { DeploymentDiagram, DeploymentRelationKind } from './model';

const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** A communication path has no direction. */
const SENTENCES: Record<DeploymentRelationKind, (from: string, to: string) => string> = {
  'communication-path': (from, to) => `A communication path joins ${from} and ${to}.`,
  'depends-on': (from, to) => `${from} depends on ${to}.`,
};

/**
 * What the diagram shows: in one sentence how much is there, then one for each element with others
 * inside that says what lies in it, and one for each relation. A relation that names an element that
 * does not exist is not there.
 */
export function describeDeploymentDiagram({ elements, relations }: DeploymentDiagram): string {
  const byId = new Map(elements.map((element) => [element.id, element]));
  const drawn = relations.filter(({ from, to }) => byId.has(from) && byId.has(to));
  const numberOf = (kind: DeploymentRelationKind) =>
    drawn.filter((relation) => relation.kind === kind).length;
  const nodes = elements.filter((element) => element.type === 'node').length;
  const summary =
    sentence(
      [
        listed(
          [
            count(nodes, 'node'),
            count(elements.length - nodes, 'artifact'),
            count(numberOf('communication-path'), 'communication path'),
            count(numberOf('depends-on'), 'dependency', 'dependencies'),
          ].filter(Boolean),
        ),
      ],
      '',
    ) ?? 'An empty deployment diagram.';
  const { childrenOf } = nestingOf(elements);
  const inside = elements.flatMap(({ id, name }) => {
    const children = childrenOf.get(id);
    return children ? [`In ${name}: ${listed(children.map((child) => child.name))}.`] : [];
  });
  const connections = drawn.map(({ kind, from, to }) =>
    SENTENCES[kind](byId.get(from)!.name, byId.get(to)!.name),
  );
  return [summary, ...inside, ...connections].join(' ').replace(/\s+/g, ' ').trim();
}
