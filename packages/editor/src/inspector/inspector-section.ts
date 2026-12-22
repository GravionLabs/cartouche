import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { Icon } from '../shell/icon';

// Material Icons (Apache 2.0): "expand_more" and "expand_less".
const EXPAND = 'M16.59 8.59 12 13.17 7.41 8.59 6 10l6 6 6-6z';
const COLLAPSE = 'm12 8-6 6 1.41 1.41L12 10.83l4.59 4.58L18 14z';

/** A part of the inspector that folds; the number is how many entries it holds. */
@Component({
  selector: 'cx-inspector-section',
  imports: [Icon],
  template: `
    <button type="button" [attr.aria-expanded]="open()" (click)="open.set(!open())">
      <cx-icon [path]="open() ? collapseIcon : expandIcon" />
      <span>{{ title() }}</span>
      @if (count()) {
        <span class="count">{{ count() }}</span>
      }
    </button>
    @if (open()) {
      <div class="body"><ng-content /></div>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--h-space-2);
    }
    button {
      display: flex;
      align-items: center;
      gap: var(--h-space-2);
      width: 100%;
      padding: 2px 0;
      color: var(--h-text-muted-color);
      text-align: left;
      background: none;
      border: 0;
      border-radius: var(--h-border-radius-md);
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    button:hover {
      color: var(--h-text-color);
    }
    .count {
      min-width: 18px;
      padding: 0 var(--h-space-2);
      color: var(--h-text-color);
      background: var(--h-surface-hover);
      border-radius: 999px;
      font-size: var(--h-font-size-xs);
      line-height: 18px;
      text-align: center;
    }
    .body {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--h-space-3);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InspectorSection {
  readonly title = input.required<string>();
  readonly count = input<number>();

  protected readonly open = signal(true);
  protected readonly expandIcon = EXPAND;
  protected readonly collapseIcon = COLLAPSE;
}
