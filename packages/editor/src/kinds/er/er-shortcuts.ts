// The shortcuts of entity-relationship diagrams. The drawing area listens for them.
import { ARROWS, shortcut } from '../../shortcuts/shortcuts';
import { bendShortcuts } from '../bend-shortcuts';

export const ADD_BESIDE = shortcut('add-beside', 'Edit', 'Add an entity beside the selected one', [
  'N',
]);

export const ADD_ATTRIBUTE = shortcut(
  'add-attribute',
  'Edit',
  'Add an attribute to the selected entity',
  ['A'],
);

export const MOVE_SELECTION = shortcut(
  'move-selection',
  'Edit',
  'Move the selected entities by one grid step',
  ARROWS.map((arrow) => `Alt+${arrow}`),
  { repeats: true },
);

export const DUPLICATE = shortcut('duplicate', 'Edit', 'Duplicate the selected entities', [
  'Mod+D',
]);

/** F2, the key that renames, does it too. */
export const EDIT_LABEL = shortcut(
  'edit-label',
  'Edit',
  'Edit the label of the selected relationship',
  ['Enter'],
);

export const ER_SHORTCUTS = [
  ADD_BESIDE,
  ADD_ATTRIBUTE,
  EDIT_LABEL,
  ...bendShortcuts('relationship'),
  // The drawing area listens for this one and the next, where it is `connectable`.
  shortcut('relate', 'Edit', 'Draw a relationship from the selected entity', ['C']),
  shortcut(
    'follow-relation',
    'Edit',
    'Follow a relationship',
    ARROWS.map((arrow) => `Mod+${arrow}`),
    { repeats: true },
  ),
  MOVE_SELECTION,
  // The canvas listens for the events of the clipboard, not for these keys.
  shortcut('copy', 'Edit', 'Copy the selected entities', ['Mod+C']),
  shortcut('cut', 'Edit', 'Cut the selected entities', ['Mod+X']),
  shortcut('paste', 'Edit', 'Paste entities', ['Mod+V']),
  DUPLICATE,
];
