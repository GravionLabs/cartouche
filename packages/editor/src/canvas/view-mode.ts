import { computed, Injectable, signal } from '@angular/core';

/**
 * The view mode: the canvas is without the controls that add something, to read a diagram or take a
 * picture of the screen. Everything else works as before. All documents share it. It is not stored:
 * the editor always opens in edit mode, or someone who wants to edit would miss the controls.
 *
 * A document that cannot be written is shown in view mode, which then cannot be left.
 */
@Injectable({ providedIn: 'root' })
export class ViewMode {
  private readonly chosen = signal(false);
  private readonly forced = signal(false);
  /** The document cannot be written: nothing is edited, and view mode stays on. */
  readonly readOnly = this.forced.asReadonly();
  readonly on = computed(() => this.forced() || this.chosen());

  toggle(): void {
    this.chosen.update((on) => !on);
  }

  setReadOnly(): void {
    this.forced.set(true);
  }
}
