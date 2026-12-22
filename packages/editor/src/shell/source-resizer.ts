import { Directive, ElementRef, inject } from '@angular/core';
import { SOURCE_MIN_WIDTH, SourcePanelState } from './source-panel-state';

/**
 * The divider between the diagram and the source panel: dragged, or moved with the arrows, Home and
 * End. Its parent holds both.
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
    '(pointerdown)': 'startResize($event)',
    '(keydown)': 'resizeKey($event)',
  },
})
export class SourceResizer {
  protected readonly source = inject(SourcePanelState);
  protected readonly minWidth = SOURCE_MIN_WIDTH;
  private readonly handle = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected startResize(event: PointerEvent): void {
    const handle = this.handle;
    handle.setPointerCapture(event.pointerId);
    const move = (moved: PointerEvent) => {
      const body = handle.parentElement?.getBoundingClientRect();
      if (body) this.source.resize(body.right - moved.clientX, this.maxWidth());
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
      Home: this.maxWidth(),
      End: SOURCE_MIN_WIDTH,
    }[event.key];
    if (next === undefined) return;
    this.source.resize(next, this.maxWidth());
    event.preventDefault();
  }

  /** The diagram keeps at least a third of the space. */
  private maxWidth(): number {
    const total = this.handle.parentElement?.getBoundingClientRect().width || window.innerWidth;
    return Math.floor((total * 2) / 3);
  }
}
