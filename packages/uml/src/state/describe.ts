import { nestingOf } from '@gravionlabs/cartouche-format';
import { count, sentence } from '@gravionlabs/cartouche-drawing';
import type { State, StateDiagram } from './model';
import { pseudostateOf } from './pseudostates';

const nameOf = (state: State): string => state.name || (pseudostateOf(state)?.called ?? state.id);

const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/**
 * What the picture of the diagram shows, in one sentence, and then one for each state with others
 * inside that says what lies in it. Choices, forks, joins and histories are counted; the pseudostates where it starts and ends are not. As in
 * the SVG, a transition from or to a state that does not exist is not there.
 */
export function describeStateDiagram({ states, transitions }: StateDiagram): string {
  const ids = new Set(states.map(({ id }) => id));
  const drawn = transitions.filter(({ from, to }) => ids.has(from) && ids.has(to));
  const real = states.filter(({ type }) => type === 'state');
  const ofType = (wanted: State['type']) => states.filter(({ type }) => type === wanted).length;
  const counted = [
    count(real.length, 'state'),
    count(ofType('choice'), 'choice'),
    count(ofType('fork'), 'fork'),
    count(ofType('join'), 'join'),
    count(ofType('history'), 'history', 'histories'),
    count(drawn.length, 'transition'),
  ].filter(Boolean);
  const summary =
    sentence(
      counted.length > 2 ? [counted.slice(0, -1).join(', '), counted.at(-1)!] : counted,
      '',
    ) ?? 'An empty state diagram.';
  const { childrenOf } = nestingOf(states);
  const inside = states.flatMap((state) => {
    const children = childrenOf.get(state.id);
    return children ? [`In ${nameOf(state)}: ${listed(children.map(nameOf))}.`] : [];
  });
  return [summary, ...inside].join(' ').replace(/\s+/g, ' ').trim();
}
