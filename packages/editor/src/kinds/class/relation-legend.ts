import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { CLASS_MARKERS, CLASS_RELATION_STYLES, RELATION_KINDS } from '@gravionlabs/cartouche-uml';
import type { Canvas } from '../../canvas/canvas';
import { RELATION_KIND_TEXTS } from './relation-kinds';

export const LEGEND_STORAGE_KEY = 'cartouche-relation-legend';

/**
 * What the lines and their ends mean; it can be folded away. What the user chooses is kept on this
 * device. Without a choice it starts folded where unfolded it would make the fitted diagram smaller.
 */
@Component({
  selector: 'cx-relation-legend',
  template: `
    <details #details [open]="open()">
      <summary (click)="toggle($event)">Relations</summary>
      <ul>
        @for (row of rows; track row.kind) {
          <li [attr.data-kind]="row.kind">
            <svg width="64" height="14" viewBox="0 0 64 14" aria-hidden="true">
              <path
                class="line"
                [attr.d]="row.line"
                [attr.stroke-dasharray]="row.dashed ? '6 4' : null"
              />
              @for (end of row.ends; track end.name) {
                <path
                  class="end"
                  [class]="'end ' + end.fill"
                  [attr.data-marker]="end.name"
                  [attr.transform]="end.transform"
                  [attr.d]="end.path"
                />
              }
            </svg>
            <span>{{ row.name }}</span>
          </li>
        }
      </ul>
    </details>
  `,
  styles: `
    :host {
      position: absolute;
      /*
       * Beside the card with the name of the diagram, where the editor shows one: folded, it then
       * lies in the room Fit keeps free at the top anyway.
       */
      top: var(--h-space-4);
      left: calc(var(--cx-top-left-wide, 0px) + var(--h-space-4));
      font-size: var(--h-font-size-xs);
      color: var(--h-text-color);
      background: var(--h-surface-card);
      border: 1px solid var(--h-content-border-color);
      border-radius: var(--h-content-border-radius);
      box-shadow: var(--h-overlay-popover-shadow);
    }
    /*
     * On a narrow canvas the inspector would hide part of the unfolded legend beside the card, so it
     * goes below. Folded it stays beside: below the card it would take room from the diagram.
     */
    @container (max-width: 50rem) {
      :host:has(details[open]) {
        top: calc(var(--cx-top-left-taken, 0px) + var(--h-space-4));
        left: var(--h-space-4);
      }
    }
    /* Not even the folded legend fits between the card and the inspector. */
    @container (max-width: 40.5rem) {
      :host {
        top: calc(var(--cx-top-left-taken, 0px) + var(--h-space-4));
        left: var(--h-space-4);
      }
    }
    summary {
      padding: var(--h-space-2) var(--h-space-3);
      font-weight: 600;
      cursor: pointer;
    }
    ul {
      margin: 0;
      padding: 0 var(--h-space-3) var(--h-space-2);
      list-style: none;
    }
    li {
      display: flex;
      align-items: center;
      gap: var(--h-space-2);
      line-height: 20px;
    }
    path {
      fill: none;
      stroke: var(--h-text-muted-color);
      stroke-width: 1.5px;
    }
    .end.hollow {
      fill: var(--h-surface-card);
    }
    .end.line {
      fill: var(--h-text-muted-color);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RelationLegend {
  /** The canvas the legend floats over. */
  readonly canvas = input.required<Canvas>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly details = viewChild.required<ElementRef<HTMLDetailsElement>>('details');
  private chosen = readChoice();
  protected readonly open = signal(this.chosen ?? true);

  constructor() {
    // A legend that comes with the first relation, after the diagram was shown.
    afterNextRender(() => {
      if (this.canvas().shown()) this.arrange();
    });
  }

  /** Folds or unfolds by the room there is, unless the user has chosen. */
  arrange(): void {
    if (this.chosen !== undefined) return;
    const details = this.details().nativeElement;
    // Unfolded to measure it, at once: Fit follows.
    details.open = true;
    const open = !this.canvas().shrinks(this.element);
    details.open = open;
    this.open.set(open);
  }

  protected toggle(event: Event): void {
    event.preventDefault();
    this.chosen = !this.open();
    this.open.set(this.chosen);
    try {
      localStorage.setItem(LEGEND_STORAGE_KEY, this.chosen ? 'open' : 'folded');
    } catch {
      // The choice then holds until the diagram is closed.
    }
  }

  protected readonly rows = RELATION_KINDS.map((kind) => {
    const { start, end, dashed } = CLASS_RELATION_STYLES[kind];
    const ends = [
      { name: start, x: 1 },
      { name: end, x: 63 },
    ].flatMap(({ name, x }) => {
      if (!name) return [];
      const { refX, refY, path, fill } = CLASS_MARKERS[name];
      return [{ name, path, fill, transform: `translate(${x - refX} ${7 - refY})` }];
    });
    // The line stops where an end begins, so that none shows through an open one.
    const from = start ? CLASS_MARKERS[start].width - 1 : 1;
    const to = end && CLASS_MARKERS[end].fill !== 'none' ? 64 - CLASS_MARKERS[end].width : 63;
    return { kind, name: RELATION_KIND_TEXTS[kind].name, line: `M${from} 7H${to}`, ends, dashed };
  });
}

/** Whether the user wants the legend unfolded; nothing when they have not said. */
function readChoice(): boolean | undefined {
  try {
    const value = localStorage.getItem(LEGEND_STORAGE_KEY);
    return value === 'open' ? true : value === 'folded' ? false : undefined;
  } catch {
    return undefined;
  }
}
