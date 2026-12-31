import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { NODE_COLORS, type NodeColor } from '@gravionlabs/cartouche-format';

/** A row of colors to choose one of: none, the named ones, or one of the user's own. */
@Component({
  selector: 'cx-color-swatches',
  template: `
    <div class="swatches" role="radiogroup" aria-label="Color">
      <button
        type="button"
        role="radio"
        class="swatch none"
        aria-label="Default"
        title="Default"
        [attr.aria-checked]="!mixed() && !value()"
        (click)="chosen.emit(undefined)"
      ></button>
      @for (color of colors; track color) {
        <button
          type="button"
          role="radio"
          class="swatch"
          [style.background]="'var(--h-' + color + '-500)'"
          [attr.aria-label]="color"
          [title]="color"
          [attr.aria-checked]="value() === color"
          (click)="chosen.emit(color)"
        ></button>
      }
      <label class="custom" [class.active]="custom()" [style.--picked]="custom()">
        <span class="dot"></span>
        <span>Custom…</span>
        <input
          type="color"
          aria-label="Custom color"
          [value]="custom() ?? '#3b82f6'"
          (change)="pick($event)"
        />
      </label>
    </div>
  `,
  styles: `
    .swatches {
      display: flex;
      flex-wrap: wrap;
      gap: var(--h-space-2);
    }
    .swatch {
      width: 24px;
      height: 24px;
      padding: 0;
      /* A pale color is hardly seen on the panel without a line (WCAG 1.4.11). */
      border: 1px solid var(--h-border-control);
      border-radius: 50%;
      cursor: pointer;
    }
    .swatch:hover {
      transform: scale(1.1);
    }
    .none {
      background: repeating-linear-gradient(
        45deg,
        var(--h-surface-card),
        var(--h-surface-card) 4px,
        var(--h-content-border-color) 4px,
        var(--h-content-border-color) 5px
      );
    }
    .swatch[aria-checked='true'],
    .custom.active {
      outline: 2px solid var(--h-text-color);
      outline-offset: 2px;
    }
    .swatch:focus-visible,
    .custom:focus-within {
      outline: 2px solid var(--h-focus-ring-color);
      outline-offset: 2px;
    }
    .custom {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: var(--h-space-2);
      height: 24px;
      padding: 0 var(--h-space-3) 0 var(--h-space-1);
      border: 1px solid var(--h-content-border-color);
      border-radius: 12px;
      font-size: var(--h-font-size-xs);
      cursor: pointer;
    }
    .dot {
      width: 16px;
      height: 16px;
      background: var(--picked, conic-gradient(red, yellow, lime, aqua, blue, magenta, red));
      border-radius: 50%;
    }
    input {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      padding: 0;
      opacity: 0;
      cursor: pointer;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ColorSwatches {
  readonly value = input<NodeColor>();
  /** Whether several elements differ in it: then no color is marked. */
  readonly mixed = input(false);
  readonly chosen = output<NodeColor | undefined>();

  protected readonly colors = NODE_COLORS;
  protected readonly custom = computed(() => {
    const value = this.value();
    return value?.startsWith('#') ? value : undefined;
  });

  protected pick(event: Event): void {
    this.chosen.emit((event.target as HTMLInputElement).value as NodeColor);
  }
}
