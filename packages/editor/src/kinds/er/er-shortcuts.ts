// The shortcuts of entity-relationship diagrams. The drawing area listens for them.
import { ARROWS, shortcut } from '../../shortcuts/shortcuts';

export const ER_SHORTCUTS = [
  shortcut('relate', 'Edit', 'Draw a relationship from the selected entity', ['C']),
  shortcut(
    'follow-relation',
    'Edit',
    'Follow a relationship',
    ARROWS.map((arrow) => `Mod+${arrow}`),
    { repeats: true },
  ),
];
