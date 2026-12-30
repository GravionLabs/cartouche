// The shortcuts of data flow diagrams. The drawing area listens for them.
import { ARROWS, shortcut } from '../../shortcuts/shortcuts';

export const ADD_BESIDE = shortcut(
  'add-beside',
  'Edit',
  'Add an element of the same type beside the selected one',
  ['N'],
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

export const DFD_SHORTCUTS = [
  ADD_BESIDE,
  MOVE_SELECTION,
  // The canvas listens for the events of the clipboard, not for these keys.
  shortcut('copy', 'Edit', 'Copy the selected elements', ['Mod+C']),
  shortcut('cut', 'Edit', 'Cut the selected elements', ['Mod+X']),
  shortcut('paste', 'Edit', 'Paste elements', ['Mod+V']),
  DUPLICATE,
];
