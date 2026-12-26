import { nestingOf } from '@gravionlabs/cartouche-format';
import { count, sentence } from '@gravionlabs/cartouche-drawing';
import type { C4Diagram, C4ElementType, C4Relation } from './model';
import type { C4Nesting } from './nesting';

const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** A relation as a sentence, on one line: `Customer uses Web app: Orders goods (HTTPS).` */
export function relationSentence(
  { text, technology }: C4Relation,
  from: string,
  to: string,
): string {
  const what = text?.trim();
  const how = technology?.trim();
  const said = `${from} uses ${to}${what ? `: ${what}` : ''}${how ? ` (${how})` : ''}`;
  const line = said.replace(/\s+/g, ' ').trim();
  return /[.!?]$/.test(line) ? line : `${line}.`;
}

/**
 * What the diagram shows: in one sentence how much is there, then one for each element with others
 * inside that says what lies in it, one that names what is external, and one for each relation. A
 * relation that names an element that does not exist is not there.
 *
 * What lies where is as in the drawing, where any element can hold others; an export that shows it
 * differently gives its own `nesting`.
 */
export function describeC4Diagram(
  { elements, relations }: C4Diagram,
  nesting: C4Nesting = nestingOf(elements),
): string {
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
  const { childrenOf } = nesting;
  const inside = elements.flatMap(({ id, name }) => {
    const children = childrenOf.get(id);
    return children ? [`In ${name}: ${listed(children.map((child) => child.name))}.`] : [];
  });
  const external = elements.filter((element) => element.external).map(({ name }) => name);
  const outside = external.length > 0 ? [`External: ${listed(external)}.`] : [];
  const connections = drawn.map((r) =>
    relationSentence(r, byId.get(r.from)!.name, byId.get(r.to)!.name),
  );
  return [summary, ...inside, ...outside, ...connections].join(' ').replace(/\s+/g, ' ').trim();
}
