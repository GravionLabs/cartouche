import { count } from '@gravionlabs/cartouche-drawing';
import { nestingOf } from '../nested/nesting';
import type { ComponentDiagram, ComponentRelationKind } from './model';

const listed = (parts: readonly string[]): string =>
  parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;

/**
 * What the picture of the diagram shows: a sentence that counts, one for each element with others
 * inside that says what lies in it, and one for each interface that says who provides and requires
 * it. As in the SVG, a relation from or to an element that does not exist is not there.
 */
export function describeComponentDiagram({ elements, relations }: ComponentDiagram): string {
  const names = new Map(elements.map(({ id, name }) => [id, name]));
  const drawn = relations.filter(({ from, to }) => names.has(from) && names.has(to));
  const of = (type: string) => elements.filter((e) => e.type === type).length;
  const counted = listed(
    [
      count(of('component'), 'component'),
      count(of('package'), 'package'),
      count(of('interface'), 'interface'),
      count(drawn.length, 'relation'),
    ].filter(Boolean),
  );
  const summary = counted ? `${counted}.` : 'An empty component diagram.';

  const { childrenOf } = nestingOf(elements);
  const inside = elements.flatMap(({ id, name }) => {
    const children = childrenOf.get(id);
    return children ? [`In ${name}: ${listed(children.map((child) => child.name))}.`] : [];
  });
  const shared = elements
    .filter(({ type }) => type === 'interface')
    .flatMap(({ id, name }) => {
      const by = (kind: ComponentRelationKind, verb: string): string[] => {
        const who = drawn.filter((r) => r.kind === kind && r.to === id);
        return who.length > 0 ? [`${verb} by ${listed(who.map((r) => names.get(r.from)!))}`] : [];
      };
      const parts = [...by('provides', 'provided'), ...by('requires', 'required')];
      return parts.length > 0 ? [`${name} is ${parts.join(' and ')}.`] : [];
    });
  return [summary, ...inside, ...shared].join(' ').replace(/\s+/g, ' ').trim();
}
