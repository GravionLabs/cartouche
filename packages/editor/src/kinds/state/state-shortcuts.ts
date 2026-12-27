// The shortcuts of state diagrams. The drawing area listens for them.
import { ARROWS, shortcut } from '../../shortcuts/shortcuts';

export const ADD_BESIDE = shortcut('add-beside', 'Edit', 'Add a state beside the selected one', [
  'N',
]);

export const MOVE_SELECTION = shortcut(
  'move-selection',
  'Edit',
  'Move the selected states by one grid step',
  ARROWS.map((arrow) => `Alt+${arrow}`),
  { repeats: true },
);

export const DUPLICATE = shortcut('duplicate', 'Edit', 'Duplicate the selected states', ['Mod+D']);

export const STATE_SHORTCUTS = [
  ADD_BESIDE,
  // The drawing area listens for these, where it is `connectable`.
  shortcut('relate', 'Edit', 'Draw a transition from the selected state', ['C']),
  shortcut(
    'follow-relation',
    'Edit',
    'Follow a transition',
    ARROWS.map((arrow) => `Mod+${arrow}`),
    { repeats: true },
  ),
  MOVE_SELECTION,
  // The canvas listens for the events of the clipboard, not for these keys.
  shortcut('copy', 'Edit', 'Copy the selected states', ['Mod+C']),
  shortcut('cut', 'Edit', 'Cut the selected states', ['Mod+X']),
  shortcut('paste', 'Edit', 'Paste states', ['Mod+V']),
  DUPLICATE,
];
