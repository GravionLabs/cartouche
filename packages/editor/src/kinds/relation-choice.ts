import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';

/** A kind of relation that can be chosen. */
export interface RelationOption<K extends string> {
  readonly kind: K;
  readonly name: string;
  readonly meaning: string;
}

/** Asks which kind of relation was drawn: a modal dialog, the first kind focused. */
@Component({
  selector: 'cx-relation-choice',
  imports: [HxButton],
  template: `
    <dialog
      #dialog
      aria-labelledby="cx-relation-choice-title"
      (keydown)="onKey($event)"
      (cancel)="cancel($event)"
    >
      <h2 id="cx-relation-choice-title">Relation from {{ from() }} to {{ to() }}</h2>
      <ul>
        @for (option of options(); track option.kind) {
          <li>
            <button
              type="button"
              class="kind"
              [attr.data-kind]="option.kind"
              (click)="choose(option.kind)"
            >
              <span class="name">{{ option.name }}</span>
              <span class="meaning">{{ option.meaning }}</span>
            </button>
          </li>
        }
      </ul>
      <button hx-button type="button" class="cancel" (click)="cancel()">Cancel</button>
    </dialog>
  `,
  styles: `
    dialog {
      min-width: 18rem;
      padding: var(--h-space-4);
      color: var(--h-text-color);
      background: var(--h-surface-card);
      border: 1px solid var(--h-content-border-color);
      border-radius: var(--h-border-radius-xl);
      box-shadow: var(--h-overlay-popover-shadow);
    }
    h2 {
      margin: 0 0 var(--h-space-3);
      font-size: var(--h-font-size-md);
    }
    ul {
      margin: 0 0 var(--h-space-3);
      padding: 0;
      list-style: none;
    }
    .kind {
      display: flex;
      flex-direction: column;
      width: 100%;
      padding: var(--h-space-2) var(--h-space-3);
      text-align: left;
      font: inherit;
      font-size: var(--h-font-size-sm);
      color: inherit;
      background: transparent;
      border: 0;
      border-radius: var(--h-border-radius-md);
      cursor: pointer;
    }
    .kind:hover,
    .kind:focus-visible {
      background: var(--h-highlight-background);
      outline: 2px solid var(--h-primary-color);
      outline-offset: -2px;
    }
    .kind:focus-visible {
      outline-color: var(--h-focus-ring-color);
    }
    .meaning {
      color: var(--h-text-muted-color);
      font-size: var(--h-font-size-xs);
    }
    /* The muted color is too faint on the highlight of the dark theme. */
    .kind:hover .meaning,
    .kind:focus-visible .meaning {
      color: inherit;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RelationChoice<K extends string> {
  /** The names of the two ends. */
  readonly from = input.required<string>();
  readonly to = input.required<string>();
  readonly options = input.required<readonly RelationOption<K>[]>();
  readonly chosen = output<K>();
  readonly cancelled = output<void>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    afterNextRender(() => {
      const dialog = this.dialog().nativeElement;
      // jsdom has no modal dialogs.
      if (dialog.showModal) dialog.showModal();
      else dialog.setAttribute('open', '');
      this.buttons()[0]?.focus();
    });
  }

  protected choose(kind: K): void {
    this.close();
    this.chosen.emit(kind);
  }

  protected cancel(event?: Event): void {
    event?.preventDefault();
    this.close();
    this.cancelled.emit();
  }

  protected onKey(event: KeyboardEvent): void {
    // Keys of the dialog are not for the editor behind it.
    event.stopPropagation();
    if (event.key === 'Escape') {
      this.cancel(event);
      return;
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const options = this.buttons();
    const at = options.indexOf(document.activeElement as HTMLElement);
    options[(at + step + options.length) % options.length]?.focus();
  }

  private buttons(): HTMLElement[] {
    return [...this.dialog().nativeElement.querySelectorAll<HTMLElement>('.kind')];
  }

  /** Closing gives the focus back to where it was. */
  private close(): void {
    this.dialog().nativeElement.close?.();
  }
}
