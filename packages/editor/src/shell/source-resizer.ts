import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { SOURCE_MIN_WIDTH, SourcePanelState } from './source-panel-state';

const CANVAS_MIN_WIDTH = 320;
/** What the divider and the border of the panel take of the row, beside the width of the panel. */
const EDGE_WIDTH = 2;
/** What the floating inspector of `shell.css` covers of the canvas: 19rem and its margin of 1rem. */
const INSPECTOR_REM = 20;

/**
 * The divider between the diagram and the source panel: dragged, or moved with the arrows, Home and
 * End. Its parent holds both. The panel takes at most two thirds of it and leaves the canvas 320 px
 * beside the inspector, where the window allows that.
 */
@Directive({
  selector: '[cxSourceResizer]',
  host: {
    role: 'separator',
    'aria-orientation': 'vertical',
    'aria-label': 'Resize the source panel',
    tabindex: '0',
    '[attr.aria-valuenow]': 'source.width()',
    '[attr.aria-valuemin]': 'minWidth',
    '[attr.aria-valuemax]': 'source.maxWidth()',
    '(pointerdown)': 'startResize($event)',
    '(keydown)': 'resizeKey($event)',
  },
})
export class SourceResizer {
  protected readonly source = inject(SourcePanelState);
  protected readonly minWidth = SOURCE_MIN_WIDTH;
  private readonly handle = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const destroyed = inject(DestroyRef);
    afterNextRender(() => {
      const body = this.handle.parentElement;
      if (!body) return;
      this.measure();
      // The window changes its size, or the inspector is shown or closed.
      const sizes =
        typeof ResizeObserver === 'undefined'
          ? undefined
          : new ResizeObserver(() => this.measure());
      sizes?.observe(body);
      // A docked inspector leaves the row; the floating one comes back with a narrow window.
      const watch = () => {
        const inspector = body.querySelector('.inspector');
        if (inspector) contents.observe(inspector, { childList: true, subtree: true });
      };
      const contents = new MutationObserver(() => {
        watch();
        this.measure();
      });
      const canvas = body.querySelector('.canvas');
      if (canvas) contents.observe(canvas, { childList: true });
      watch();
      destroyed.onDestroy(() => {
        sizes?.disconnect();
        contents.disconnect();
      });
    });
  }

  protected startResize(event: PointerEvent): void {
    const handle = this.handle;
    handle.setPointerCapture(event.pointerId);
    const move = (moved: PointerEvent) => {
      const body = handle.parentElement?.getBoundingClientRect();
      if (body) this.source.resize(body.right - moved.clientX);
    };
    const stop = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
      handle.removeEventListener('pointercancel', stop);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
    event.preventDefault();
  }

  protected resizeKey(event: KeyboardEvent): void {
    const step = event.shiftKey ? 80 : 24;
    const width = this.source.width();
    const next = {
      ArrowLeft: width + step,
      ArrowRight: width - step,
      Home: this.source.maxWidth(),
      End: SOURCE_MIN_WIDTH,
    }[event.key];
    if (next === undefined) return;
    this.source.resize(next);
    event.preventDefault();
  }

  private measure(): void {
    const body = this.handle.parentElement;
    const total = body?.getBoundingClientRect().width || window.innerWidth;
    const root = this.handle.ownerDocument.documentElement;
    const rem = parseFloat(getComputedStyle(root).fontSize) || 16;
    const inspector = body?.querySelector('.inspector cx-inspector-frame')
      ? INSPECTOR_REM * rem
      : 0;
    this.source.limit(Math.min((total * 2) / 3, total - EDGE_WIDTH - CANVAS_MIN_WIDTH - inspector));
  }
}
