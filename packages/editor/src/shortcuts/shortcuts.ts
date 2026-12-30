// The keyboard shortcuts that work for every kind of diagram; a kind adds its own with its module
// (ADR 0003). Every listener, tooltip, the dialog and `docs/guide/shortcuts.md` (a test keeps the
// guide and the code alike) come from these lists.
// Modeled on apps/web/src/app/editor/shortcuts.ts of GravionLabs/ariadne at 58d8016.

import type { CommandContribution } from '../documents/editor-kind';

export const SHORTCUT_GROUPS = ['File', 'Documents', 'Edit', 'View', 'Help'] as const;
export type ShortcutGroup = (typeof SHORTCUT_GROUPS)[number];

/**
 * Where a shortcut applies. A field the user types in keeps its own keys; only the shortcuts of the
 * files and of the command palette also work there, so that the browser's own Open, Save and Print
 * never show instead.
 */
export type ShortcutScope = 'everywhere' | 'outside-fields';

export interface Shortcut {
  readonly id: string;
  readonly name: string;
  readonly group: ShortcutGroup;
  /**
   * The alternatives, each as keys joined by `+`. `Mod` is Ctrl, or Cmd on macOS; `Alt` is Option
   * there.
   */
  readonly keys: readonly string[];
  readonly where: ShortcutScope;
  /** The alternatives are a run of keys, shown as the first one to the last one. */
  readonly range?: boolean;
  /** Holding the keys does it again and again. */
  readonly repeats?: boolean;
  /** Also works while no document is open. */
  readonly withoutDocument?: boolean;
}

/** One entry of a list; outside fields unless `more` says otherwise. */
export const shortcut = (
  id: string,
  group: ShortcutGroup,
  name: string,
  keys: readonly string[],
  more: Partial<Pick<Shortcut, 'where' | 'range' | 'repeats' | 'withoutDocument'>> = {},
): Shortcut => ({ id, group, name, keys, where: 'outside-fields', ...more });

export const ARROWS: readonly string[] = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const ARROW_CAPS: Readonly<Record<string, string>> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
};

const FILE = { where: 'everywhere' } as const;
const REPEATS = { repeats: true } as const;

export const SHORTCUTS: readonly Shortcut[] = [
  shortcut('open', 'File', 'Open a diagram', ['Mod+O'], { ...FILE, withoutDocument: true }),
  shortcut('save', 'File', 'Save', ['Mod+S'], FILE),
  shortcut('save-as', 'File', 'Save as', ['Mod+Shift+S'], FILE),
  // Only where the host can print, and only with a diagram: else the key stays the browser's.
  shortcut('print', 'File', 'Print the diagram', ['Mod+P'], FILE),
  shortcut(
    'tab-number',
    'Documents',
    'Show the tab with that number',
    [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `Alt+${n}`),
    { range: true },
  ),
  shortcut('tab-last', 'Documents', 'Show the last tab', ['Alt+9']),
  shortcut('tab-previous', 'Documents', 'Show the previous tab', ['Alt+PageUp'], REPEATS),
  shortcut('tab-next', 'Documents', 'Show the next tab', ['Alt+PageDown'], REPEATS),
  shortcut('tab-close', 'Documents', 'Close the tab', ['Alt+W']),
  shortcut('undo', 'Edit', 'Undo', ['Mod+Z'], REPEATS),
  shortcut('redo', 'Edit', 'Redo', ['Mod+Shift+Z', 'Mod+Y'], REPEATS),
  // The key that macOS calls Delete is Backspace.
  shortcut('delete', 'Edit', 'Delete the selection', ['Delete', 'Backspace']),
  shortcut('rename', 'Edit', 'Rename the selection', ['F2']),
  // The canvas listens for the keys.
  shortcut('context-menu', 'Edit', 'Open the context menu', ['Shift+F10', 'ContextMenu']),
  // The canvas listens for the arrows.
  shortcut('select-nearest', 'Edit', 'Select the nearest element', ARROWS, REPEATS),
  shortcut('select-all', 'Edit', 'Select everything', ['Mod+A']),
  shortcut('clear-selection', 'Edit', 'Clear the selection', ['Escape']),
  // The source panel keeps the key for its text, see the toolbar.
  shortcut('find', 'View', 'Find an element', ['Mod+F']),
  shortcut('view-mode', 'View', 'View mode', ['V']),
  shortcut('zoom-in', 'View', 'Zoom in', ['+'], REPEATS),
  shortcut('zoom-out', 'View', 'Zoom out', ['-'], REPEATS),
  shortcut('fit', 'View', 'Fit to screen', ['0'], REPEATS),
  shortcut('zoom-selection', 'View', 'Zoom to selection', ['Z'], REPEATS),
  shortcut('full-screen', 'View', 'Full screen', ['F']),
  // Only where the program has settings.
  shortcut('settings', 'View', 'Settings', ['Mod+,'], { withoutDocument: true }),
  shortcut('palette', 'Help', 'Command palette', ['Mod+K'], {
    where: 'everywhere',
    withoutDocument: true,
  }),
  shortcut('shortcuts', 'Help', 'Keyboard shortcuts', ['?'], { withoutDocument: true }),
];

/**
 * The keys of the commands that add notes and frames, which documents of the kinds that have them get
 * beside those of their kind.
 */
export const ANNOTATION_SHORTCUTS = {
  note: shortcut('add-note', 'Edit', 'Add a note, linked to the selected element', ['T']),
  frame: shortcut('add-frame', 'Edit', 'Add a frame around the selected elements', ['Shift+F']),
} as const;

export function shortcutById(id: string): Shortcut | undefined {
  return SHORTCUTS.find((candidate) => candidate.id === id);
}

/**
 * The shortcuts a kind adds with its commands. A command with the id of a shortcut above, such as
 * `delete`, takes the keys of that one instead.
 */
export function kindShortcuts(commands: readonly CommandContribution[]): Shortcut[] {
  return commands.flatMap(({ id, label, group, shortcut: keys }) =>
    keys && !shortcutById(id)
      ? [shortcut(id, group === 'edit' ? 'Edit' : 'View', label, [keys])]
      : [],
  );
}

/** Whether the user of this browser is on a Mac, or a device with its keys. */
export function isMac(view: Window | null | undefined = globalThis.window): boolean {
  return /Mac|iPhone|iPad/.test(view?.navigator.platform ?? '');
}

interface Combo {
  readonly mod: boolean;
  readonly shift: boolean;
  readonly alt: boolean;
  readonly key: string;
}

function parse(keys: string): Combo {
  // The key itself may be `+`.
  const parts = keys === '+' ? [keys] : keys.split('+');
  const key = parts.pop()!;
  return {
    mod: parts.includes('Mod'),
    shift: parts.includes('Shift'),
    alt: parts.includes('Alt'),
    key,
  };
}

/** The keys of one alternative, one entry per key cap. */
export function keyCaps(keys: string, mac: boolean): string[] {
  const { mod, shift, alt, key } = parse(keys);
  return [
    ...(mod ? [mac ? 'Cmd' : 'Ctrl'] : []),
    ...(alt ? [mac ? 'Option' : 'Alt'] : []),
    ...(shift ? ['Shift'] : []),
    key === 'Escape' ? 'Esc' : (ARROW_CAPS[key] ?? key),
  ];
}

/** The alternatives to show: of a run only its two ends. */
export function shownKeys({ keys, range }: Shortcut): readonly string[] {
  return range ? [keys[0], keys[keys.length - 1]] : keys;
}

/** The keys as one text, e.g. `Ctrl+Shift+Z, Ctrl+Y` or `Alt+1 to Alt+8`. */
export function keyText(of: Shortcut, mac: boolean): string {
  return shownKeys(of)
    .map((keys) => keyCaps(keys, mac).join('+'))
    .join(of.range ? ' to ' : ', ');
}

/** The value of `aria-keyshortcuts`. */
export function ariaKeys({ keys }: Shortcut, mac: boolean): string {
  return keys
    .map((one) => {
      const { mod, shift, alt, key } = parse(one);
      return [
        ...(mod ? [mac ? 'Meta' : 'Control'] : []),
        ...(alt ? ['Alt'] : []),
        ...(shift ? ['Shift'] : []),
        key === '+' ? 'Plus' : key,
      ].join('+');
    })
    .join(' ');
}

function matches(event: KeyboardEvent, keys: string): boolean {
  const { mod, shift, alt, key } = parse(keys);
  if (mod !== (event.ctrlKey || event.metaKey) || alt !== event.altKey) return false;
  // With Ctrl, `Alt` is AltGr on Windows, which `mod` has excluded.
  if (alt) {
    if (event.shiftKey !== shift) return false;
    // A letter is the one on the key, which AZERTY and Dvorak have in other places than QWERTY.
    // Only when Option on macOS has made another character of it does its place count.
    const letter = /^[A-Z]$/.test(key);
    if (letter && /^[a-z]$/i.test(event.key)) return event.key.toUpperCase() === key;
    return event.code === (/^\d$/.test(key) ? `Digit${key}` : letter ? `Key${key}` : key);
  }
  // Which signs need Shift differs between keyboards.
  const sign = key.length === 1 && !/[a-z]/i.test(key);
  if (!sign && event.shiftKey !== shift) return false;
  const pressed = event.key?.toLowerCase();
  return pressed === key.toLowerCase() || (key === '+' && pressed === '=');
}

/** The index of the alternative of a shortcut that an event is, or -1. */
export function alternativeOf(event: KeyboardEvent, { keys }: Shortcut): number {
  return keys.findIndex((one) => matches(event, one));
}

/** A field the user types in: it has its own shortcuts. */
export function isTextEntry(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || !!target.closest('input, textarea, select, [contenteditable]'))
  );
}

/**
 * The shortcut of `among` that an event is, if it applies where the event comes from; `null`
 * otherwise, also when something else has handled the event.
 */
export function shortcutOf(event: KeyboardEvent, among: readonly Shortcut[]): Shortcut | null {
  if (event.defaultPrevented) return null;
  const found = among.find((candidate) => alternativeOf(event, candidate) >= 0);
  if (!found || (found.where === 'outside-fields' && isTextEntry(event.target))) return null;
  return found;
}

/** What is in the page while a question or a dialog is open, also one that is no `<dialog>`. */
export const OPEN_MODAL = 'dialog[open], [aria-modal="true"]';

/**
 * Whether the keys may act now: not while a question or a dialog is open, and, held down, only what
 * repeats.
 */
export function mayRun(event: KeyboardEvent, of: Shortcut, document: Document): boolean {
  // The command palette is a dialog of the CDK, which is no `<dialog>`.
  return (!event.repeat || !!of.repeats) && !document.querySelector(OPEN_MODAL);
}
