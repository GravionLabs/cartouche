// The shortcuts of class diagrams. The class canvas and the drawing area listen for them.
import { ARROWS, shortcut } from '../../shortcuts/shortcuts';

export const ADD_BESIDE = shortcut('add-beside', 'Edit', 'Add a class beside the selected one', [
  'N',
]);

export const ADD_ATTRIBUTE = shortcut(
  'add-attribute',
  'Edit',
  'Add an attribute to the selected class',
  ['A'],
);

export const ADD_METHOD = shortcut('add-method', 'Edit', 'Add a method to the selected class', [
  'M',
]);

/** F2, the key that renames, does it too. */
export const EDIT_LABEL = shortcut(
  'edit-label',
  'Edit',
  'Edit the label of the selected relation',
  ['Enter'],
);

export const MOVE_CLASS = shortcut(
  'move-class',
  'Edit',
  'Move the selected class by one grid step',
  ARROWS.map((arrow) => `Alt+${arrow}`),
  { repeats: true },
);

export const DUPLICATE = shortcut(
  'duplicate',
  'Edit',
  'Duplicate the selected classes and packages',
  ['Mod+D'],
);

/** The handles on the bends of a relation listen for these themselves. */
const BEND_SHORTCUTS = [
  shortcut('add-bend', 'Edit', 'Add a bend, on a middle handle of the selected relation', [
    'Enter',
  ]),
  shortcut('move-bend', 'Edit', 'Move the bend with the focus by one grid step', ARROWS, {
    repeats: true,
  }),
  shortcut('remove-bend', 'Edit', 'Remove the bend with the focus', ['Delete', 'Backspace']),
];

export const CLASS_SHORTCUTS = [
  ADD_BESIDE,
  ADD_ATTRIBUTE,
  ADD_METHOD,
  EDIT_LABEL,
  ...BEND_SHORTCUTS,
  // The drawing area listens for this one and the next, where it is `connectable`.
  shortcut('relate', 'Edit', 'Draw a relation from the selected class', ['C']),
  shortcut(
    'follow-relation',
    'Edit',
    'Follow a relation',
    ARROWS.map((arrow) => `Mod+${arrow}`),
    { repeats: true },
  ),
  MOVE_CLASS,
  // The class canvas listens for the events of the clipboard, not for these keys.
  shortcut('copy', 'Edit', 'Copy the selected classes and packages', ['Mod+C']),
  shortcut('cut', 'Edit', 'Cut the selected classes and packages', ['Mod+X']),
  shortcut('paste', 'Edit', 'Paste classes and packages', ['Mod+V']),
  DUPLICATE,
];
