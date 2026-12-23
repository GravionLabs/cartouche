// The shortcuts of activity diagrams. The drawing area listens for them, where it is `connectable`.
import { ARROWS, shortcut } from '../../shortcuts/shortcuts';

export const ACTIVITY_SHORTCUTS = [
  shortcut('relate', 'Edit', 'Draw a flow from the selected node', ['C']),
  shortcut(
    'follow-relation',
    'Edit',
    'Follow a flow',
    ARROWS.map((arrow) => `Mod+${arrow}`),
    { repeats: true },
  ),
];
