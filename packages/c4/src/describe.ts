import { count, sentence } from '@gravionlabs/cartouche-drawing';
import type { C4Diagram, C4ElementType, C4Relation } from './model';
import { nestingOf } from './nesting';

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
 * What the diagram shows: in one sentence how much is there, then one for each boundary with
 * elements inside that says what lies in it, and one for each relation. A relation that names an
 * element that does not exist is not there.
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
            count(numberOf('person'), 'person'),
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
  const connections = drawn.map((r) =>
    relationSentence(r, byId.get(r.from)!.name, byId.get(r.to)!.name),
  );
  return [summary, ...inside, ...connections].join(' ').replace(/\s+/g, ' ').trim();
}
