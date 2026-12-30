import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { Direction, Point, Rect } from '@gravionlabs/cartouche-format';
import { HxButton, HxTooltip } from '@gravionlabs/helix-ui';
import type { Canvas } from '../canvas/canvas';
import { ViewMode } from '../canvas/view-mode';
import { DocumentStore } from '../documents/document-store';
import { Icon } from '../shell/icon';
import { ariaKeys, isMac, keyCaps, type Shortcut } from '../shortcuts/shortcuts';
import { BUTTON_SIZE, buttonPlace } from './next-element-button-place';

/** An element something may follow, as its kind says. */
export interface NextFrom {
  readonly id: string;
  /** The name of the button. */
  readonly label: string;
  readonly direction: Direction;
}

/**
 * The "+" beside the selected element in the direction of the flow, for whatever kind. It adds
 * nothing itself. It is gone while something is dragged, in view mode and in a locked document.
 * It lies over the canvas and is no part of it, so no export or print has it.
 */
@Component({
  selector: 'cx-next-element-button',
  imports: [HxButton, HxTooltip, Icon],
  template: `
    @if (shown(); as button) {
      <button
        hx-button
        type="button"
        variant="outlined"
        iconOnly
        class="next"
        [style.left.px]="button.left"
        [style.top.px]="button.top"
        [style.width.px]="size"
        [style.height.px]="size"
        [attr.aria-label]="button.label"
        [attr.aria-keyshortcuts]="ariaShortcut()"
        [hx-tooltip]="button.label"
        [hxTooltipShortcut]="caps()"
        hxTooltipPosition="bottom"
        (click)="pressed.emit()"
      >
        <cx-icon name="add" />
      </button>
    }
  `,
  styles: `
    /* Clipped and not scrolled, also when the button is outside the view and gets the focus. */
    :host {
      position: absolute;
      inset: 0;
      overflow: clip;
      pointer-events: none;
    }

    .next {
      position: absolute;
      min-width: 0;
      padding: 0;
      border-radius: 50%;
      background: var(--h-surface-card);
      pointer-events: auto;
    }

    @media print {
      :host {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NextElementButton {
  readonly canvas = input.required<Canvas>();
  /** The element the button is of; without one there is no button. */
  readonly from = input<NextFrom | undefined>();
  /** By id, where the elements are drawn; what a layout also holds for the lines does not count. */
  readonly elements = input.required<ReadonlyMap<string, Rect>>();
  readonly lines =
    input.required<readonly { readonly id: string; readonly path?: readonly Point[] }[]>();
  /** The keys that do the same, where there are any. */
  readonly shortcut = input<Shortcut>();
  readonly pressed = output<void>();

  private readonly viewMode = inject(ViewMode);
  private readonly store = inject(DocumentStore);

  protected readonly size = BUTTON_SIZE;
  protected readonly caps = computed(() => {
    const shortcut = this.shortcut();
    return shortcut ? keyCaps(shortcut.keys[0]!, isMac()) : [];
  });
  protected readonly ariaShortcut = computed(() => {
    const shortcut = this.shortcut();
    return shortcut ? ariaKeys(shortcut, isMac()) : null;
  });

  protected readonly shown = computed(() => {
    const canvas = this.canvas();
    const from = this.from();
    const rect = from && this.elements().get(from.id);
    if (!from || !rect || !canvas.shown()) return undefined;
    if (canvas.dragging() || this.viewMode.on() || this.store.locked()) return undefined;
    // `toView` reads the pan and zoom, which are no signals.
    canvas.viewChanges();
    const lineIds = new Set(this.lines().map(({ id }) => id));
    const elements = [...this.elements()].filter(([id]) => !lineIds.has(id));
    const place = buttonPlace({
      rect,
      direction: from.direction,
      elements: elements.map(([, area]) => area),
      paths: this.lines().flatMap(({ path }) => (path ? [path] : [])),
      scale: canvas.scale(),
    });
    const { x, y } = canvas.toView(place);
    return { label: from.label, left: x - BUTTON_SIZE / 2, top: y - BUTTON_SIZE / 2 };
  });
}
