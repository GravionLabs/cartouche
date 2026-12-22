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

  register(canvas: Canvas): void {
    this.current.set(canvas);
  }

  unregister(canvas: Canvas): void {
    if (this.current() === canvas) this.current.set(null);
  }
}
