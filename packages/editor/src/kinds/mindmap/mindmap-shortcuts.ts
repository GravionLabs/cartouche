// The shortcuts of mind maps. The canvas listens for them.
import { ARROWS, shortcut } from '../../shortcuts/shortcuts';

export const ADD_SIBLING = shortcut(
  'add-sibling',
  'Edit',
  'Add a topic after the selected one; on the central topic, a child',
  ['Enter'],
);

// Without a selected topic the key is not taken: it moves the focus out of the diagram.
export const ADD_CHILD = shortcut('add-child', 'Edit', 'Add a child to the selected topic', [
  'Tab',
]);

export const STEP = shortcut(
  'tree-step',
  'Edit',
  'Select the parent, a child or a sibling of the selected topic',
  ARROWS,
  { repeats: true },
);

export const MOVE = shortcut(
  'tree-move',
  'Edit',
  'Move the selected topic among its siblings, or one level out or in',
  ARROWS.map((arrow) => `Alt+${arrow}`),
  { repeats: true },
);

export const MINDMAP_SHORTCUTS = [ADD_SIBLING, ADD_CHILD, STEP, MOVE];
