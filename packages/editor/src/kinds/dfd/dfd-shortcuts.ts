// The shortcuts of data flow diagrams. The drawing area listens for them.
import { ARROWS, shortcut } from '../../shortcuts/shortcuts';

export const ADD_NEXT = shortcut('add-next', 'Edit', 'Add the next process with its flow', ['N']);

export const CHOOSE_NEXT = shortcut(
  'choose-next',
  'Edit',
  'Choose the next element and add it with its flow',
  ['Shift+N'],
);

export const MOVE_SELECTION = shortcut(
  'move-selection',
  'Edit',
  'Move the selected elements by one grid step',
  ARROWS.map((arrow) => `Alt+${arrow}`),
  { repeats: true },
);

export const DUPLICATE = shortcut('duplicate', 'Edit', 'Duplicate the selected elements', [
  'Mod+D',
]);

/** F2, the key that renames, does it too. */
export const EDIT_TEXT = shortcut('edit-label', 'Edit', 'Edit the text of the selected flow', [
  'Enter',
]);

export const DFD_SHORTCUTS = [
  ADD_NEXT,
  CHOOSE_NEXT,
  EDIT_TEXT,
  // The drawing area listens for these, where it is `connectable`.
  shortcut('relate', 'Edit', 'Draw a flow from the selected element', ['C']),
  shortcut(
    'follow-relation',
    'Edit',
    'Follow a flow',
    ARROWS.map((arrow) => `Mod+${arrow}`),
    { repeats: true },
  ),
  MOVE_SELECTION,
  // The canvas listens for the events of the clipboard, not for these keys.
  shortcut('copy', 'Edit', 'Copy the selected elements', ['Mod+C']),
  shortcut('cut', 'Edit', 'Cut the selected elements', ['Mod+X']),
  shortcut('paste', 'Edit', 'Paste elements', ['Mod+V']),
  DUPLICATE,
];
