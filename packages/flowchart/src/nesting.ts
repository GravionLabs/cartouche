// What the exporters show inside what.

import { ancestorsOf, type Nesting, nestingOf } from '@gravionlabs/cartouche-format';
import type { FlowchartLine, FlowchartNode } from './model';
import { holdsNodes } from './rules';

/**
 * The nesting as it can be shown: only a group holds others, and a `parent` that is no group, names
 * nothing or leads in a circle back to the node itself puts it in none.
 */
export function groupNesting(nodes: readonly FlowchartNode[]): Nesting<FlowchartNode> {
  const groups = new Set(nodes.filter((n) => holdsNodes(n.type)).map(({ id }) => id));
  return nestingOf(
    nodes.map((node) => {
      if (node.parent === undefined || groups.has(node.parent)) return node;
      const { parent: _, ...rest } = node;
      return rest;
    }),
  );
}

/** Whether one end of a line lies in the other, as far as that is shown. */
export function joinsOwnGroup(
  nesting: Nesting<FlowchartNode>,
  { from, to }: FlowchartLine,
): boolean {
  return ancestorsOf(nesting, from).includes(to) || ancestorsOf(nesting, to).includes(from);
}
