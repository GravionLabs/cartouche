// The shortcuts of class diagrams. The class canvas and the drawing area listen for them.
import { ARROWS, shortcut } from '../../shortcuts/shortcuts';

export const ADD_BESIDE = shortcut('add-beside', 'Edit', 'Add a class beside the selected one', [
  'N',
]);

export const MOVE_CLASS = shortcut(
  'move-class',
  'Edit',
  'Move the selected class by one grid step',
  ARROWS.map((arrow) => `Alt+${arrow}`),
  { repeats: true },
);

export const CLASS_SHORTCUTS = [
  ADD_BESIDE,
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
];
