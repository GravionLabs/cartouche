// The shortcuts of C4 diagrams. The drawing area listens for them.
import { shortcut } from '../../shortcuts/shortcuts';

export const DUPLICATE = shortcut('duplicate', 'Edit', 'Duplicate the selected elements', [
  'Mod+D',
]);

export const C4_SHORTCUTS = [
  // The canvas listens for the events of the clipboard, not for these keys.
  shortcut('copy', 'Edit', 'Copy the selected elements', ['Mod+C']),
  shortcut('cut', 'Edit', 'Cut the selected elements', ['Mod+X']),
  shortcut('paste', 'Edit', 'Paste elements', ['Mod+V']),
  DUPLICATE,
];
