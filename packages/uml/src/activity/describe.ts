import { count, sentence } from '@gravionlabs/cartouche-drawing';
import type { ActivityDiagram, ActivityNode } from './model';
import { flowText } from './size';

const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/**
 * What each node is called: its name, else what it is. A diamond that only merges and a bar that
 * only joins are called so; several of the same without a name are numbered.
 */
function namesOf({ nodes, flows }: ActivityDiagram): Map<string, string> {
  const several = (ids: readonly string[], id: string) => ids.filter((i) => i === id).length > 1;
  const sources = flows.map(({ from }) => from);
  const targets = flows.map(({ to }) => to);
  const what = ({ id, type }: ActivityNode): string => {
    const merging = several(targets, id) && !several(sources, id);
    switch (type) {
      case 'initial':
        return 'start';
      case 'final':
        return 'end';
      case 'decision':
        return merging ? 'merge' : 'decision';
      case 'fork':
        return merging ? 'join' : 'fork';
      case 'action':
        return 'action';
    }
  };
  const unnamed = nodes.filter((n) => !n.name).map((n) => [n.id, what(n)] as const);
  const totals = new Map<string, number>();
  for (const [, word] of unnamed) totals.set(word, (totals.get(word) ?? 0) + 1);
  const seen = new Map<string, number>();
  const names = new Map(nodes.map(({ id, name }) => [id, name ?? '']));
  for (const [id, word] of unnamed) {
    const number = (seen.get(word) ?? 0) + 1;
    seen.set(word, number);
    names.set(id, totals.get(word)! > 1 ? `${word} ${number}` : `the ${word}`);
  }
  return names;
}

/**
 * What the picture of the diagram shows: in one sentence how much is there, and then for each node
 * what follows on it, with the guards. As in the SVG, a flow from or to a node that does not exist
 * is not there.
 */
export function describeActivityDiagram(diagram: ActivityDiagram): string {
  const ids = new Set(diagram.nodes.map(({ id }) => id));
  const drawn = diagram.flows.filter(({ from, to }) => ids.has(from) && ids.has(to));
  const actions = diagram.nodes.filter(({ type }) => type === 'action');
  const summary =
    sentence([count(actions.length, 'action'), count(drawn.length, 'flow')], '') ??
    'An empty activity diagram.';
  const names = namesOf({ ...diagram, flows: drawn });
  const order = diagram.nodes.flatMap(({ id }) => {
    const next = drawn
      .filter(({ from }) => from === id)
      .map((flow) => [names.get(flow.to)!, flowText(flow)].filter(Boolean).join(' '));
    return next.length > 0 ? [`After ${names.get(id)}: ${listed(next)}.`] : [];
  });
  return [summary, ...order].join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * The text alternative of the picture: what `describeActivityDiagram` says, and with lanes which
 * nodes are in each of them and which are outside all.
 */
export function describeActivityPicture(diagram: ActivityDiagram): string {
  const text = describeActivityDiagram(diagram);
  const { lanes, nodes, flows } = diagram;
  if (!lanes?.length) return text;
  const ids = new Set(nodes.map(({ id }) => id));
  const names = namesOf({
    ...diagram,
    flows: flows.filter(({ from, to }) => ids.has(from) && ids.has(to)),
  });
  const known = new Set(lanes.map(({ id }) => id));
  const of = (lane: string | undefined) =>
    listed(
      nodes
        .filter((n) => (known.has(n.lane ?? '') ? n.lane : undefined) === lane)
        .map(({ id }) => names.get(id)!),
    );
  const outside = of(undefined);
  return [
    text,
    ...lanes.map(({ id, name }) => `In the lane ${name}: ${of(id) || 'nothing'}.`),
    ...(outside ? [`Outside all lanes: ${outside}.`] : []),
  ]
    .join(' ')
    .replace(/\s+/g, ' ');
}
