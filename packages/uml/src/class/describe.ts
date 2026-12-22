import { count, sentence } from '@gravionlabs/cartouche-drawing';
import type { ClassDiagram } from './model';

/**
 * What the picture of the diagram shows, in one sentence. As in the SVG, a relation to a class that
 * does not exist is not there.
 */
export function describeClassDiagram({ packages, classes, relations }: ClassDiagram): string {
  const ids = new Set(classes.map(({ id }) => id));
  const drawn = relations.filter(({ from, to }) => ids.has(from) && ids.has(to));
  return (
    sentence(
      [count(classes.length, 'class', 'classes'), count(drawn.length, 'relation')],
      count(packages.length, 'package'),
    ) ?? 'An empty class diagram.'
  );
}
