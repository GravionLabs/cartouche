// What the exporters show inside what.

import { ancestorsOf, type Nesting, nestingOf, onlyInHolders } from '@gravionlabs/cartouche-format';
import type { FlowchartLine, FlowchartNode } from './model';
import { holdsNodes } from './rules';

/**
 * The nesting as it can be shown: only a group holds others, and a `parent` that is no group, names
 * nothing or leads in a circle back to the node itself puts it in none.
 */
export const groupNesting = (nodes: readonly FlowchartNode[]): Nesting<FlowchartNode> =>
  nestingOf(onlyInHolders(nodes, ({ type }) => holdsNodes(type)));

/** Whether one end of a line lies in the other, as far as that is shown. */
export function joinsOwnGroup(
  nesting: Nesting<FlowchartNode>,
  { from, to }: FlowchartLine,
): boolean {
  return ancestorsOf(nesting, from).includes(to) || ancestorsOf(nesting, to).includes(from);
}
