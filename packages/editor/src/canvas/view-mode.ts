import { Injectable, signal } from '@angular/core';

/**
 * The view mode: the canvas is without the controls that add something, to read a diagram or take a
 * picture of the screen. Everything else works as before. All documents share it. It is not stored:
 * the editor always opens in edit mode, or someone who wants to edit would miss the controls.
 */
@Injectable({ providedIn: 'root' })
export class ViewMode {
  private readonly chosen = signal(false);
  readonly on = this.chosen.asReadonly();

  toggle(): void {
    this.chosen.update((on) => !on);
  }
}
