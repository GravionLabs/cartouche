// The keys of sequence diagrams.
import { type Shortcut, shortcut } from '../../shortcuts/shortcuts';

export const DUPLICATE = shortcut(
  'sequence-duplicate',
  'Edit',
  'Duplicate the selected messages, fragments and participants',
  ['Mod+D'],
);

/** The panel of the walkthrough listens for these. */
export const WALKTHROUGH_SHORTCUTS: readonly Shortcut[] = [
  shortcut('walk-back', 'View', 'Walkthrough: previous message', ['ArrowLeft'], { repeats: true }),
  shortcut('walk-next', 'View', 'Walkthrough: next message', ['ArrowRight'], { repeats: true }),
  shortcut('walk-start', 'View', 'Walkthrough: go to the start', ['ArrowUp', 'Home']),
  shortcut('walk-end', 'View', 'Walkthrough: go to the end', ['ArrowDown', 'End']),
  shortcut('walk-exit', 'View', 'End the walkthrough', ['Escape']),
];

export const GROUP = shortcut('sequence-group', 'Edit', 'Group the selected participants', [
  'Mod+G',
]);

export const UNGROUP = shortcut('sequence-ungroup', 'Edit', 'Take the selected groups apart', [
  'Mod+Shift+G',
]);

export const SEQUENCE_SHORTCUTS: readonly Shortcut[] = [
  // The sequence canvas listens for the events of the clipboard, not for these keys.
  shortcut('sequence-copy', 'Edit', 'Copy the selected messages, fragments and participants', [
    'Mod+C',
  ]),
  shortcut('sequence-cut', 'Edit', 'Cut the selected messages, fragments and participants', [
    'Mod+X',
  ]),
  shortcut('sequence-paste', 'Edit', 'Paste messages, fragments and participants', ['Mod+V']),
  DUPLICATE,
  // The sequence canvas listens for these.
  GROUP,
  UNGROUP,
  ...WALKTHROUGH_SHORTCUTS,
];
