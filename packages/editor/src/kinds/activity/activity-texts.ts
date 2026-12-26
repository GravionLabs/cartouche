import type { ActivityLane, ActivityNode, ActivityNodeType } from '@gravionlabs/cartouche-uml';

/** What a node of each type is called. */
export const TYPE_TEXTS: Readonly<Record<ActivityNodeType, string>> = {
  action: 'Action',
  initial: 'Start',
  final: 'End',
  decision: 'Decision',
  fork: 'Fork',
};

const onOneLine = (name: string): string => name.replace(/\s*\n\s*/g, ' ');

/** A name on one line; a node without one goes by its type. */
export const nodeName = ({ name, type }: ActivityNode): string =>
  (name && onOneLine(name)) || TYPE_TEXTS[type];

export const laneName = ({ name }: Pick<ActivityLane, 'name'>): string => onOneLine(name);

/** The name of a node with its type, for screen readers. */
export function nodeLabel(node: ActivityNode): string {
  const type = TYPE_TEXTS[node.type];
  return node.name ? `${type} ${nodeName(node)}` : type;
}
