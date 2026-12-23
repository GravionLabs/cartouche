// Follows Ariadne (https://github.com/GravionLabs/ariadne):
// apps/web/src/app/editor/layout-menu.ts and .html at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import { ChangeDetectionStrategy, Component, computed, input, viewChild } from '@angular/core';
import type { Alignment, Axis, Direction, Spacing } from '@gravionlabs/cartouche-format';
import { HxTooltip } from '@gravionlabs/helix-ui';
import type { OpenDocument } from '../documents/document-registry';
import type { LayoutContribution } from '../documents/editor-kind';
import { CanvasControls } from '../canvas/canvas-controls';
import { Icon, type IconName } from './icon';
import { ToolbarMenu } from './toolbar-menu';

const DIRECTIONS: readonly { id: Direction; label: string; icon: IconName }[] = [
  { id: 'top-bottom', label: 'Top to bottom', icon: 'directionDown' },
  { id: 'bottom-top', label: 'Bottom to top', icon: 'directionUp' },
  { id: 'left-right', label: 'Left to right', icon: 'directionRight' },
  { id: 'right-left', label: 'Right to left', icon: 'directionLeft' },
];
const SPACINGS: readonly { id: Spacing; label: string }[] = [
  { id: 'compact', label: 'Compact' },
  { id: 'normal', label: 'Normal' },
  { id: 'spacious', label: 'Spacious' },
];
const ALIGNMENTS: readonly { id: Alignment; label: string; icon: IconName }[] = [
  { id: 'left', label: 'Align left', icon: 'alignLeft' },
  { id: 'center', label: 'Align center', icon: 'alignCenter' },
  { id: 'right', label: 'Align right', icon: 'alignRight' },
  { id: 'top', label: 'Align top', icon: 'alignTop' },
  { id: 'middle', label: 'Align middle', icon: 'alignMiddle' },
  { id: 'bottom', label: 'Align bottom', icon: 'alignBottom' },
];
const AXES: readonly { id: Axis; label: string; icon: IconName }[] = [
  { id: 'across', label: 'Distribute across', icon: 'distributeAcross' },
  { id: 'down', label: 'Distribute down', icon: 'distributeDown' },
];

/**
 * The layout menu of the toolbar, for a kind that has a {@link LayoutContribution}: the direction,
 * the spacing, aligning and distributing the selection, and "lay out anew". After a choice that
 * arranges the whole diagram anew, all of it is in view.
 */
@Component({
  selector: 'cx-layout-menu',
  imports: [HxTooltip, Icon, ToolbarMenu],
  template: `
    <cx-toolbar-menu action="layout" label="Layout" [summary]="summary()" [icon]="current().icon">
      <div role="group" aria-label="Direction">
        <header aria-hidden="true">Direction</header>
        @for (direction of directions; track direction.id) {
          <button
            type="button"
            role="menuitemradio"
            class="item"
            [attr.data-direction]="direction.id"
            [attr.aria-checked]="layout().direction() === direction.id"
            (click)="choose(layout().setDirection, direction.id)"
          >
            <cx-icon class="mark" [name]="direction.icon" />
            <span class="name">{{ direction.label }}</span>
            <span class="mark">
              @if (layout().direction() === direction.id) {
                <cx-icon name="ok" />
              }
            </span>
          </button>
        }
      </div>
      <div role="group" aria-label="Spacing">
        <header aria-hidden="true">Spacing</header>
        @for (spacing of spacings; track spacing.id) {
          <button
            type="button"
            role="menuitemradio"
            class="item"
            [attr.data-spacing]="spacing.id"
            [attr.aria-checked]="layout().spacing() === spacing.id"
            (click)="choose(layout().setSpacing, spacing.id)"
          >
            <span class="mark"></span>
            <span class="name">{{ spacing.label }}</span>
            <span class="mark">
              @if (layout().spacing() === spacing.id) {
                <cx-icon name="ok" />
              }
            </span>
          </button>
        }
      </div>
      @if (layout().arrange; as arrange) {
        <hr />
        <div role="group" aria-label="Align">
          <header aria-hidden="true">Align</header>
          @for (alignment of alignments; track alignment.id) {
            <button
              type="button"
              role="menuitem"
              class="item"
              [attr.data-align]="alignment.id"
              [attr.aria-disabled]="arrange.canAlign() ? null : true"
              (click)="align(alignment.id)"
            >
              <cx-icon class="mark" [name]="alignment.icon" />
              <span class="name">{{ alignment.label }}</span>
            </button>
          }
        </div>
        <div role="group" aria-label="Distribute">
          <header aria-hidden="true">Distribute</header>
          @for (axis of axes; track axis.id) {
            <button
              type="button"
              role="menuitem"
              class="item"
              [attr.data-distribute]="axis.id"
              [attr.aria-disabled]="arrange.canDistribute() ? null : true"
              (click)="distribute(axis.id)"
            >
              <cx-icon class="mark" [name]="axis.icon" />
              <span class="name">{{ axis.label }}</span>
            </button>
          }
        </div>
      }
      <hr />
      <button
        type="button"
        role="menuitem"
        class="item"
        data-layout="anew"
        hx-tooltip="Clears all positions and arranges the diagram again. Undo brings them back."
        hxTooltipPosition="right"
        [attr.aria-disabled]="layout().arranged() ? null : true"
        (click)="anew()"
      >
        <cx-icon class="mark" name="relayout" />
        <span class="name">Lay out anew</span>
      </button>
    </cx-toolbar-menu>
  `,
  styleUrl: './menu-item.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LayoutMenu {
  readonly layout = input.required<LayoutContribution>();
  readonly document = input.required<OpenDocument>();

  private readonly menu = viewChild.required(ToolbarMenu);

  protected readonly directions = DIRECTIONS;
  protected readonly spacings = SPACINGS;
  protected readonly alignments = ALIGNMENTS;
  protected readonly axes = AXES;
  protected readonly current = computed(() =>
    DIRECTIONS.find(({ id }) => id === this.layout().direction())!,
  );
  protected readonly summary = computed(() => {
    const spacing = SPACINGS.find(({ id }) => id === this.layout().spacing())!;
    return `Layout: ${this.current().label.toLowerCase()}, ${spacing.label.toLowerCase()} spacing`;
  });

  protected choose<T>(set: (value: T) => void, value: T): void {
    set(value);
    this.finish();
  }

  protected anew(): void {
    if (!this.layout().arranged()) return;
    this.layout().layOutAnew();
    this.finish();
  }

  // Only the selection moves, so the view stays where it is.
  protected align(alignment: Alignment): void {
    const arrange = this.layout().arrange;
    if (!arrange?.canAlign()) return;
    arrange.align(alignment);
    this.menu().done();
  }

  protected distribute(axis: Axis): void {
    const arrange = this.layout().arrange;
    if (!arrange?.canDistribute()) return;
    arrange.distribute(axis);
    this.menu().done();
  }

  private finish(): void {
    this.menu().done();
    this.document().injector.get(CanvasControls).canvas()?.fitWhenDrawn();
  }
}
