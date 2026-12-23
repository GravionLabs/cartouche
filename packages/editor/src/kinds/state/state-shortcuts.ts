// The shortcuts of state diagrams. The drawing area listens for them.
import { ARROWS, shortcut } from '../../shortcuts/shortcuts';

export const STATE_SHORTCUTS = [
  // The drawing area listens for these, where it is `connectable`.
  shortcut('relate', 'Edit', 'Draw a transition from the selected state', ['C']),
  shortcut(
    'follow-relation',
    'Edit',
    'Follow a transition',
    ARROWS.map((arrow) => `Mod+${arrow}`),
    { repeats: true },
  ),
];
