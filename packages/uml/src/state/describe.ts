import { count, sentence } from '@gravionlabs/cartouche-drawing';
import type { StateDiagram } from './model';

/**
 * What the diagram shows, in one sentence. The pseudostates where it starts and ends are not counted,
 * and a transition from or to a state that does not exist is not there.
 */
export function describeStateDiagram({ states, transitions }: StateDiagram): string {
  const ids = new Set(states.map(({ id }) => id));
  const drawn = transitions.filter(({ from, to }) => ids.has(from) && ids.has(to));
  const what = [
    count(states.filter(({ type }) => type === 'state').length, 'state'),
    count(drawn.length, 'transition'),
  ];
  return sentence(what, '') ?? 'An empty state diagram.';
}
