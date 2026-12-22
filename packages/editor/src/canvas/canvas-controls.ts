import { Injectable, signal } from '@angular/core';
import type { Canvas } from './canvas';

/**
 * The way from the frame of the editor to the canvas of a document: a `cx-canvas` in the injector of
 * the document registers itself here. Each document has its own.
 */
@Injectable()
export class CanvasControls {
  private readonly current = signal<Canvas | null>(null);
  readonly canvas = this.current.asReadonly();
  private readonly panels = new Set<Element>();

  register(canvas: Canvas): void {
    this.current.set(canvas);
  }

  unregister(canvas: Canvas): void {
    if (this.current() === canvas) this.current.set(null);
  }

  /** A panel that floats over the canvas and hides what is under it. */
  cover(panel: Element): void {
    this.panels.add(panel);
  }

  uncover(panel: Element): void {
    this.panels.delete(panel);
  }

  /** Where the panels are now, in the coordinates of the window. */
  covered(): DOMRect[] {
    return [...this.panels]
      .map((panel) => panel.getBoundingClientRect())
      .filter(({ width, height }) => width > 0 && height > 0);
  }
}
