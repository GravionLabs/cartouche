// The shortcuts of activity diagrams. The drawing area listens for them, where it is `connectable`.
import { ARROWS, shortcut } from '../../shortcuts/shortcuts';

export const ADD_BESIDE = shortcut('add-beside', 'Edit', 'Add an action beside the selected node', [
  'N',
]);

export const MOVE_SELECTION = shortcut(
  'move-selection',
  'Edit',
  'Move the selected nodes by one grid step',
  ARROWS.map((arrow) => `Alt+${arrow}`),
  { repeats: true },
);

export const DUPLICATE = shortcut('duplicate', 'Edit', 'Duplicate the selected nodes', ['Mod+D']);

export const ACTIVITY_SHORTCUTS = [
  ADD_BESIDE,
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
