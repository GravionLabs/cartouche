import { Injectable, signal } from '@angular/core';
import type { Canvas } from './canvas';

/** The least and the largest scale of a canvas; 1 is 100 %. */
export const ZOOM_LIMITS = { min: 0.05, max: 2 } as const;

/**
 * The way from the frame of the editor to the canvas of a document: a `cx-canvas` in the injector of
 * the document registers itself here. Each document has its own.
 */
@Injectable()
export class CanvasControls {
  private readonly current = signal<Canvas | null>(null);
  readonly canvas = this.current.asReadonly();
  /** The panels over the canvas, and whether Fit keeps the diagram clear of each. */
  private readonly panels = new Map<Element, boolean>();
  /** Those of {@link panels} that a selection opens. */
  private readonly opened = new Set<Element>();
  private readonly resizes = signal(0);
  /** Changes when the canvas or a panel over it gets another size. */
  readonly sizeChanges = this.resizes.asReadonly();
  private observer?: ResizeObserver;

  /** Has {@link sizeChanges} follow the size of this element. */
  watch(element: Element): void {
    // Absent where nothing is laid out, as in jsdom.
    if (!globalThis.ResizeObserver) return;
    this.observer ??= new ResizeObserver(() => this.resizes.update((n) => n + 1));
    this.observer.observe(element, { box: 'border-box' });
  }

  unwatch(element: Element): void {
    this.observer?.unobserve(element);
  }

  private readonly wanted = signal<string | null>(null);
  /** The frame whose name, or note whose text, an inspector is to go to, until it has done so. */
  readonly fieldWanted = this.wanted.asReadonly();

  /** Asks the inspector to go to that field; the canvas itself has the one for the text of a note. */
  wantField(id: string): void {
    this.wanted.set(id);
  }

  fieldTaken(): void {
    this.wanted.set(null);
  }

  register(canvas: Canvas): void {
    this.current.set(canvas);
  }

  unregister(canvas: Canvas): void {
    if (this.current() === canvas) this.current.set(null);
  }

  /**
   * A panel that floats over the canvas and hides what is under it. Fit keeps the diagram clear of
   * it, unless `fit` is false. `bySelection` marks one that a selection opens.
   */
  cover(panel: Element, fit = true, bySelection = false): void {
    this.panels.set(panel, fit);
    this.watch(panel);
    if (bySelection) this.opened.add(panel);
  }

  uncover(panel: Element): void {
    this.unwatch(panel);
    this.panels.delete(panel);
    this.opened.delete(panel);
  }

  /** Where the panels of {@link cover} are now, in the coordinates of the window. */
  covered(): DOMRect[] {
    return rects([...this.panels.keys()]);
  }

  /** As {@link covered}, for the panels a selection has opened. */
  coveredBySelection(): DOMRect[] {
    return rects([...this.opened]);
  }

  /** The panels a selection has opened that lie over this point of the window. */
  openedAt(x: number, y: number): HTMLElement[] {
    return ([...this.opened] as HTMLElement[]).filter((panel) => {
      const { left, right, top, bottom } = panel.getBoundingClientRect();
      return x >= left && x < right && y >= top && y < bottom;
    });
  }

  /** As {@link covered}, for the panels Fit keeps clear of, without the given one. */
  keptClear(except?: Element): DOMRect[] {
    return rects(
      [...this.panels].flatMap(([panel, fit]) => (fit && panel !== except ? [panel] : [])),
    );
  }
}

function rects(panels: readonly Element[]): DOMRect[] {
  return panels
    .map((panel) => panel.getBoundingClientRect())
    .filter(({ width, height }) => width > 0 && height > 0);
}
