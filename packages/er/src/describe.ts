import { count, sentence } from '@gravionlabs/cartouche-drawing';
import type { ErDiagram } from './model';

/**
 * What the diagram shows, in one sentence. A relationship to an entity that does not exist is not
 * drawn, so it is not counted.
 */
export function describeErDiagram({ entities, relationships }: ErDiagram): string {
  const ids = new Set(entities.map(({ id }) => id));
  const drawn = relationships.filter(({ from, to }) => ids.has(from) && ids.has(to));
  const parts = [count(entities.length, 'entity', 'entities'), count(drawn.length, 'relationship')];
  // Nothing contains entities.
  return sentence(parts, '') ?? 'An empty entity-relationship diagram.';
}
