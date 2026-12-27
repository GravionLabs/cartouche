// Follows Ariadne (https://github.com/GravionLabs/ariadne):
// apps/web/src/app/editor/grid-menu.ts and .html at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { type GridSize, GridPreference } from '../canvas/grid-preference';
import { Icon } from './icon';
import { ToolbarMenu } from './toolbar-menu';

const SIZES: readonly { id: GridSize; label: string }[] = [
  { id: 'dense', label: 'Dense' },
  { id: 'normal', label: 'Normal' },
  { id: 'wide', label: 'Wide' },
];

/**
 * The grid menu of the toolbar: show or hide the grid, switch snapping to it and set its size. It
 * stays open after a choice, so the grid can be tuned while looking at it.
 */
@Component({
  selector: 'cx-grid-menu',
  imports: [Icon, ToolbarMenu],
  template: `
    <cx-toolbar-menu
      action="grid"
      label="Grid"
      [summary]="summary()"
      [icon]="grid.shown() ? 'grid' : 'gridOff'"
      [on]="grid.shown()"
    >
      <button
        type="button"
        role="menuitemcheckbox"
        class="item"
        data-grid="shown"
        [attr.aria-checked]="grid.shown()"
        (click)="grid.setShown(!grid.shown())"
      >
        <span class="mark"></span>
        <span class="name">Show grid</span>
        <span class="mark">
          @if (grid.shown()) {
            <cx-icon name="ok" />
          }
        </span>
      </button>
      <button
        type="button"
        role="menuitemcheckbox"
        class="item"
        data-grid="snap"
        [attr.aria-checked]="grid.snap()"
        (click)="grid.setSnap(!grid.snap())"
      >
        <span class="mark"></span>
        <span class="name">Snap to grid</span>
        <span class="mark">
          @if (grid.snap()) {
            <cx-icon name="ok" />
          }
        </span>
      </button>
      <div role="group" aria-label="Grid size">
        <header aria-hidden="true">Grid size</header>
        @for (size of sizes; track size.id) {
          <button
            type="button"
            role="menuitemradio"
            class="item"
            [attr.data-size]="size.id"
            [attr.aria-checked]="grid.size() === size.id"
            (click)="grid.setSize(size.id)"
          >
            <span class="mark"></span>
            <span class="name">{{ size.label }}</span>
            <span class="mark">
              @if (grid.size() === size.id) {
                <cx-icon name="ok" />
              }
            </span>
          </button>
        }
      </div>
    </cx-toolbar-menu>
  `,
  styleUrl: './menu-item.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GridMenu {
  protected readonly grid = inject(GridPreference);
  protected readonly sizes = SIZES;
  protected readonly summary = computed(() => {
    const size = SIZES.find(({ id }) => id === this.grid.size())!;
    return this.grid.shown() ? `Grid: shown, ${size.label.toLowerCase()}` : 'Grid: hidden';
  });
}
