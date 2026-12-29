// What may lie in what, and what a line may join; the findings and the edits share it.

import { ancestorsOf, nestingOf } from '@gravionlabs/cartouche-format';
import type { FlowchartLine, FlowchartNode, FlowchartNodeType } from './model';

/** Only a group holds other nodes. */
export const holdsNodes = (type: FlowchartNodeType): boolean => type === 'group';

/**
 * The lines between a group and something inside it, however deep, in either direction. In a circle
 * of parents nothing counts as inside: the circle is a mistake of its own.
 */
export function linesIntoOwnGroup(
  nodes: readonly FlowchartNode[],
  lines: readonly FlowchartLine[],
): readonly FlowchartLine[] {
  const nesting = nestingOf(nodes);
  const groups = new Set(nodes.filter((n) => holdsNodes(n.type)).map(({ id }) => id));
  const contains = (group: string, id: string) =>
    groups.has(group) && ancestorsOf(nesting, id).includes(group);
  return lines.filter(({ from, to }) => contains(from, to) || contains(to, from));
}
