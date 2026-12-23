// What the canvases of the kinds with cards share of their keyboard: their own keys, and what they
// tell a screen reader.

import { DestroyRef, DOCUMENT, ElementRef, inject, signal } from '@angular/core';
import { mayRun, type Shortcut, shortcutOf } from '../shortcuts/shortcuts';

/**
 * Runs `run` for these shortcuts, pressed in the diagram or nowhere in particular. Called in the
 * constructor of a canvas component, so that it listens before the canvas inside, which takes an
 * arrow with Alt for one without.
 */
export function onDiagramKeys(
  shortcuts: readonly Shortcut[],
  connecting: () => boolean,
  run: (shortcut: Shortcut, event: KeyboardEvent) => void,
): void {
  const document = inject(DOCUMENT);
  const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const onKey = (event: KeyboardEvent) => {
    const shortcut = shortcutOf(event, shortcuts);
    const target = event.target as Node;
    if (!shortcut || !(target === document.body || element.contains(target))) return;
    // Neither a selection step of the canvas nor the browser's Back.
    event.preventDefault();
    event.stopPropagation();
    // While a line waits for its target, the arrows and the selection belong to it.
    if (mayRun(event, shortcut, document) && !connecting()) run(shortcut, event);
  };
  document.addEventListener('keydown', onKey, true);
  inject(DestroyRef).onDestroy(() => document.removeEventListener('keydown', onKey, true));
}

/** What a screen reader is told, and how to say it. */
export function announcer() {
  const announcement = signal('');
  return {
    announcement: announcement.asReadonly(),
    announce(message: string): void {
      // The same words again are only read after a change of the text.
      announcement.update((last) => (last === message ? `${message}\u00a0` : message));
    },
  };
}
