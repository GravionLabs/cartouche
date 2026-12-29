import { count, sentence } from '@gravionlabs/cartouche-drawing';
import { nestingOf } from '@gravionlabs/cartouche-format';
import type { ClassDiagram } from './model';

/**
 * What the picture of the diagram shows, in one sentence, and then one for each package with others
 * inside that names them, and one for the values of each class that has some. As in the SVG, a
 * relation to a class that does not exist is not there.
 */
export function describeClassDiagram({ packages, classes, relations }: ClassDiagram): string {
  const ids = new Set(classes.map(({ id }) => id));
  const drawn = relations.filter(({ from, to }) => ids.has(from) && ids.has(to));
  const summary =
    sentence(
      [count(classes.length, 'class', 'classes'), count(drawn.length, 'relation')],
      count(packages.length, 'package'),
    ) ?? 'An empty class diagram.';
  const { childrenOf } = nestingOf(packages);
  const nested = packages.flatMap(({ id, name }) => {
    const inside = childrenOf.get(id)?.map((p) => p.name) ?? [];
    if (inside.length === 0) return [];
    return inside.length === 1
      ? [`The package ${inside[0]} lies in ${name}.`]
      : [`The packages ${inside.slice(0, -1).join(', ')} and ${inside.at(-1)} lie in ${name}.`];
  });
  const values = classes.flatMap(({ name, values = [] }) =>
    values.length > 0
      ? [`${name} has the ${values.length === 1 ? 'value' : 'values'} ${values.join(', ')}.`]
      : [],
  );
  return [summary, ...nested, ...values].join(' ').replace(/\s+/g, ' ').trim();
}
