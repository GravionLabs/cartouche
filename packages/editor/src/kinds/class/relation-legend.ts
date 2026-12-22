import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CLASS_MARKERS, CLASS_RELATION_STYLES, RELATION_KINDS } from '@gravionlabs/cartouche-uml';
import { RELATION_KIND_TEXTS } from './relation-kinds';

/** What the lines and their ends mean; it can be folded away. */
@Component({
  selector: 'cx-relation-legend',
  template: `
    <details open>
      <summary>Relations</summary>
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
      /* Below the card with the name of the diagram, where the editor shows one. */
      top: calc(var(--cx-top-left-taken, 0px) + var(--h-space-4));
      left: var(--h-space-4);
      font-size: var(--h-font-size-xs);
      color: var(--h-text-color);
      background: var(--h-surface-card);
      border: 1px solid var(--h-content-border-color);
      border-radius: var(--h-content-border-radius);
      box-shadow: var(--h-overlay-popover-shadow);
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
