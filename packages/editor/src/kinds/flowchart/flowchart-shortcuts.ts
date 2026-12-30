// The shortcuts of flowcharts. The drawing area listens for them.
import { ARROWS, shortcut } from '../../shortcuts/shortcuts';

export const ADD_NEXT = shortcut('add-next', 'Edit', 'Add the next process with its line', ['N']);

export const CHOOSE_NEXT = shortcut(
  'choose-next',
  'Edit',
  'Choose the next node and add it with its line',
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
export const EDIT_TEXT = shortcut('edit-label', 'Edit', 'Edit the text of the selected line', [
  'Enter',
]);

export const GROUP = shortcut('group', 'Edit', 'Group the selected nodes', ['Mod+G']);

export const UNGROUP = shortcut('ungroup', 'Edit', 'Take the selected groups apart', [
  'Mod+Shift+G',
]);

export const FLOWCHART_SHORTCUTS = [
  ADD_NEXT,
  CHOOSE_NEXT,
  EDIT_TEXT,
  // The drawing area listens for these, where it is `connectable`.
  shortcut('relate', 'Edit', 'Draw a line from the selected node', ['C']),
  shortcut(
    'follow-relation',
    'Edit',
    'Follow a line',
    ARROWS.map((arrow) => `Mod+${arrow}`),
    { repeats: true },
  ),
  MOVE_SELECTION,
  GROUP,
  UNGROUP,
  // The canvas listens for the events of the clipboard, not for these keys.
  shortcut('copy', 'Edit', 'Copy the selected nodes', ['Mod+C']),
  shortcut('cut', 'Edit', 'Cut the selected nodes', ['Mod+X']),
  shortcut('paste', 'Edit', 'Paste nodes', ['Mod+V']),
  DUPLICATE,
];
