import { count, nestingOf, sentence } from '@gravionlabs/cartouche-drawing';
import type { C4Diagram, C4ElementType } from './model';

const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/**
 * What the diagram shows: in one sentence how much is there, then one for each element with others
 * inside that says what lies in it, one that names what is external, and one for each relation. A
 * relation that names an element that does not exist is not there.
 */
export function describeC4Diagram({ elements, relations }: C4Diagram): string {
  const byId = new Map(elements.map((element) => [element.id, element]));
  const drawn = relations.filter(({ from, to }) => byId.has(from) && byId.has(to));
  const numberOf = (type: C4ElementType) =>
    elements.filter((element) => element.type === type).length;
  const summary =
    sentence(
      [
        listed(
          [
            count(numberOf('person'), 'person', 'people'),
            count(numberOf('system'), 'software system'),
            count(numberOf('container'), 'container'),
            count(drawn.length, 'relation'),
          ].filter(Boolean),
        ),
      ],
      count(numberOf('boundary'), 'boundary', 'boundaries'),
    ) ?? 'An empty C4 diagram.';
  const { childrenOf } = nestingOf(elements);
  const inside = elements.flatMap(({ id, name }) => {
    const children = childrenOf.get(id);
    return children ? [`In ${name}: ${listed(children.map((child) => child.name))}.`] : [];
  });
  const external = elements.filter((element) => element.external).map(({ name }) => name);
  const outside = external.length > 0 ? [`External: ${listed(external)}.`] : [];
  const connections = drawn.map(({ from, to, text, technology }) => {
    const what = [text, technology && `[${technology}]`].filter(Boolean).join(' ');
    return `${byId.get(from)!.name} to ${byId.get(to)!.name}${what ? `: ${what}` : ''}.`;
  });
  return [summary, ...inside, ...outside, ...connections].join(' ').replace(/\s+/g, ' ').trim();
}
