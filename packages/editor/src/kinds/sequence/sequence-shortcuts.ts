// The keys only sequence diagrams have; the panel of the walkthrough listens for them.
import { type Shortcut, shortcut } from '../../shortcuts/shortcuts';

export const SEQUENCE_SHORTCUTS: readonly Shortcut[] = [
  shortcut('walk-back', 'View', 'Walkthrough: previous message', ['ArrowLeft'], { repeats: true }),
  shortcut('walk-next', 'View', 'Walkthrough: next message', ['ArrowRight'], { repeats: true }),
  shortcut('walk-start', 'View', 'Walkthrough: go to the start', ['ArrowUp', 'Home']),
  shortcut('walk-end', 'View', 'Walkthrough: go to the end', ['ArrowDown', 'End']),
  shortcut('walk-exit', 'View', 'End the walkthrough', ['Escape']),
];
