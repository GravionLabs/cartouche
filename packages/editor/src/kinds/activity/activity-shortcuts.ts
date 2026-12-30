// The shortcuts of activity diagrams. The drawing area listens for them, where it is `connectable`.
import { ARROWS, shortcut } from '../../shortcuts/shortcuts';

export const ADD_NEXT = shortcut('add-next', 'Edit', 'Add the next action with its flow', ['N']);

export const CHOOSE_NEXT = shortcut(
  'choose-next',
  'Edit',
  'Choose the next node and add it with its flow',
  ['Shift+N'],
);

export const MOVE_SELECTION = shortcut(
  'move-selection',
  'Edit',
  'Move the selected nodes by one grid step',
  ARROWS.map((arrow) => `Alt+${arrow}`),
  { repeats: true },
);

export const DUPLICATE = shortcut('duplicate', 'Edit', 'Duplicate the selected nodes', ['Mod+D']);

/** F2, the key that renames, does it too. */
export const EDIT_GUARD = shortcut('edit-guard', 'Edit', 'Edit the guard of the selected flow', [
  'Enter',
]);

export const ACTIVITY_SHORTCUTS = [
  ADD_NEXT,
  CHOOSE_NEXT,
  EDIT_GUARD,
  shortcut('relate', 'Edit', 'Draw a flow from the selected node', ['C']),
  shortcut(
    'follow-relation',
    'Edit',
    'Follow a flow',
    ARROWS.map((arrow) => `Mod+${arrow}`),
    { repeats: true },
  ),
  MOVE_SELECTION,
  // The canvas listens for the events of the clipboard, not for these keys.
  shortcut('copy', 'Edit', 'Copy the selected nodes', ['Mod+C']),
  shortcut('cut', 'Edit', 'Cut the selected nodes', ['Mod+X']),
  shortcut('paste', 'Edit', 'Paste nodes', ['Mod+V']),
  DUPLICATE,
];
