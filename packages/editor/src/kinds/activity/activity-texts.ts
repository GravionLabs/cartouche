import type { ActivityNode, ActivityNodeType } from '@gravionlabs/cartouche-uml';

/** What a node of each type is called. */
export const TYPE_TEXTS: Readonly<Record<ActivityNodeType, string>> = {
  action: 'Action',
  initial: 'Start',
  final: 'End',
  decision: 'Decision',
  fork: 'Fork',
};

/** A name on one line; a node without one goes by its type. */
export const nodeName = ({ name, type }: ActivityNode): string =>
  name?.replace(/\s*\n\s*/g, ' ') || TYPE_TEXTS[type];

/** The name of a node with its type, for screen readers. */
export function nodeLabel(node: ActivityNode): string {
  const type = TYPE_TEXTS[node.type];
  return node.name ? `${type} ${nodeName(node)}` : type;
}
