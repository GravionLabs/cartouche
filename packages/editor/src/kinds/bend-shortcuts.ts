// The shortcuts of the handles on the bends of a line, which listen for them themselves.
import { ARROWS, type Shortcut, shortcut } from '../shortcuts/shortcuts';

/** For the list of a kind whose lines have bends; `line` is what the kind calls one. */
export const bendShortcuts = (line: string): readonly Shortcut[] => [
  shortcut('add-bend', 'Edit', `Add a bend, on a middle handle of the selected ${line}`, ['Enter']),
  shortcut('move-bend', 'Edit', 'Move the bend with the focus by one grid step', ARROWS, {
    repeats: true,
  }),
  shortcut('remove-bend', 'Edit', 'Remove the bend with the focus', ['Delete', 'Backspace']),
];
