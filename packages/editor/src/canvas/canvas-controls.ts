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
  private readonly topPanels = new Set<Element>();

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
    this.topPanels.delete(panel);
  }

  /** A panel that floats at the top: it hides what is under it, and Fit keeps the diagram below. */
  coverTop(panel: Element): void {
    this.topPanels.add(panel);
  }

  /** Where the panels of {@link cover} are now, in the coordinates of the window. */
  covered(): DOMRect[] {
    return rects(this.panels);
  }

  /** As {@link covered}, for the panels of {@link coverTop}. */
  coveredTop(): DOMRect[] {
    return rects(this.topPanels);
  }
}

function rects(panels: ReadonlySet<Element>): DOMRect[] {
  return [...panels]
    .map((panel) => panel.getBoundingClientRect())
    .filter(({ width, height }) => width > 0 && height > 0);
}
