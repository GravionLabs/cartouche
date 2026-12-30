import { computed, Directive, input } from '@angular/core';

/** The size of the text of a card at 100 %, in px: `--h-font-size-xs`, the text of its rows. */
const CARD_TEXT = 12;
/** Text that is smaller than this on the screen, in px, cannot be read. */
const SMALLEST_READABLE = 4;

/** Whether the zoom is so far out that the text of a card cannot be read; 1 is 100 %. */
export function isFar(scale: number): boolean {
  return CARD_TEXT * scale < SMALLEST_READABLE;
}

/**
 * Sets `cx-far` on its element while {@link isFar}. What a card then leaves out are styles of its
 * kind: the canvas knows no kind.
 */
@Directive({
  selector: '[cxFarZoom]',
  host: { '[class.cx-far]': 'far()' },
})
export class FarZoom {
  /** The zoom as it is drawn. */
  readonly cxFarZoom = input.required<number>();
  protected readonly far = computed(() => isFar(this.cxFarZoom()));
}
