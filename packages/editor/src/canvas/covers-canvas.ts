import { Directive, effect, ElementRef, inject, input } from '@angular/core';
import { CanvasControls } from './canvas-controls';

/**
 * Marks an element that floats over the canvas, so that a selected element is not shown under it
 * and, unless `cxFit` is false, Fit keeps the diagram clear of it. The canvas is that of the given controls, without them of the injector.
 */
@Directive({ selector: '[cxCoversCanvas]' })
export class CoversCanvas {
  readonly controls = input<CanvasControls | ''>('', { alias: 'cxCoversCanvas' });
  readonly fit = input(true, { alias: 'cxFit' });

  constructor() {
    const element = inject<ElementRef<Element>>(ElementRef).nativeElement;
    const injected = inject(CanvasControls, { optional: true });
    effect((onCleanup) => {
      const controls = this.controls() || injected;
      controls?.cover(element, this.fit());
      onCleanup(() => controls?.uncover(element));
    });
  }
}
