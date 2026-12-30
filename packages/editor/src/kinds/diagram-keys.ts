// What the canvases of the kinds with cards share of their keyboard: their own keys, and what they
// tell a screen reader.

import { DestroyRef, DOCUMENT, ElementRef, inject, signal } from '@angular/core';
import { isArrow } from '../canvas/annotation-steps';
import { CanvasControls } from '../canvas/canvas-controls';
import { mayRun, type Shortcut, shortcutOf } from '../shortcuts/shortcuts';

/**
 * Runs `run` for these shortcuts, pressed in the diagram or nowhere in particular. Called in the
 * constructor of a canvas component, so that it listens before the canvas inside, which takes an
 * arrow with Alt for one without. Alt with an arrow is left to that canvas when a note or frame is
 * selected, which no kind knows.
 */
export function onDiagramKeys(
  shortcuts: readonly Shortcut[],
  connecting: () => boolean,
  run: (shortcut: Shortcut, event: KeyboardEvent) => void,
): void {
  const document = inject(DOCUMENT);
  const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const controls = inject(CanvasControls, { optional: true });
  const onKey = (event: KeyboardEvent) => {
    const shortcut = shortcutOf(event, shortcuts);
    const target = event.target as Node;
    if (!shortcut || !(target === document.body || element.contains(target))) return;
    // Neither a selection step of the canvas nor the browser's Back.
    event.preventDefault();
    event.stopPropagation();
    // While a line waits for its target, the arrows and the selection belong to it.
    if (!mayRun(event, shortcut, document) || connecting()) return;
    const { key, altKey } = event;
    if (altKey && isArrow(key) && controls?.canvas()?.moveAnnotated(key)) return;
    run(shortcut, event);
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
