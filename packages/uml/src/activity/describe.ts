import { count, sentence } from '@gravionlabs/cartouche-drawing';
import type { ActivityDiagram } from './model';

/**
 * What an activity diagram shows, in one sentence. A flow from or to a node that does not exist is
 * not there.
 */
export function describeActivityDiagram({ nodes, flows }: ActivityDiagram): string {
  const ids = new Set(nodes.map(({ id }) => id));
  const drawn = flows.filter(({ from, to }) => ids.has(from) && ids.has(to));
  return (
    sentence([count(nodes.length, 'node'), count(drawn.length, 'flow')], '') ??
    'An empty activity diagram.'
  );
}
