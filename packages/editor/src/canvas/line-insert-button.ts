import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { HxButton, HxTooltip } from '@gravionlabs/helix-ui';
import { Icon } from '../shell/icon';
import { INSERT_SIZE } from './canvas-lines';
import type { CanvasPoint } from './canvas-model';

/**
 * The "+" on a line, which inserts an element into it. It changes nothing itself. A press is for the
 * button, not for the line or the view.
 */
@Component({
  selector: 'cx-line-insert-button',
  imports: [HxButton, HxTooltip, Icon],
  host: {
    '(pointerdown)': '$event.stopPropagation()',
    '(mousedown)': '$event.stopPropagation()',
    '(keydown.enter)': '$event.stopPropagation()',
    '(keydown.space)': '$event.stopPropagation()',
  },
  template: `
    <button
      hx-button
      type="button"
      variant="outlined"
      iconOnly
      class="cx-line-insert"
      [style.width.px]="size"
      [style.height.px]="size"
      aria-label="Insert into the line"
      hx-tooltip="Insert into the line"
      hxTooltipPosition="bottom"
      (click)="onClick($event)"
    >
      <cx-icon name="add" />
    </button>
  `,
  styles: `
    :host {
      position: absolute;
    }

    .cx-line-insert {
      display: flex;
      min-width: 0;
      padding: 0;
      border-radius: 50%;
      background: var(--h-surface-card);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LineInsertButton {
  /** With the middle of the button in the window, as a press by key has no place of its own. */
  readonly pressed = output<CanvasPoint>();

  protected readonly size = INSERT_SIZE;

  protected onClick(event: Event): void {
    const { left, top, width, height } = (event.currentTarget as Element).getBoundingClientRect();
    this.pressed.emit({ x: left + width / 2, y: top + height / 2 });
  }
}
