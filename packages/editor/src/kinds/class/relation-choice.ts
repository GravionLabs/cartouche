import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';
import { RELATION_KINDS, type RelationKind } from '@gravionlabs/cartouche-uml';
import { HxButton } from '@gravionlabs/helix-ui';
import { RELATION_KIND_TEXTS } from './relation-kinds';

/** Asks which kind of relation was drawn: a modal dialog, association first and focused. */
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
        @for (kind of kinds; track kind) {
          <li>
            <button type="button" class="kind" [attr.data-kind]="kind" (click)="choose(kind)">
              <span class="name">{{ texts[kind].name }}</span>
              <span class="meaning">{{ texts[kind].meaning }}</span>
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
export class RelationChoice {
  /** The names of the two classes. */
  readonly from = input.required<string>();
  readonly to = input.required<string>();
  readonly chosen = output<RelationKind>();
  readonly cancelled = output<void>();

  protected readonly kinds = RELATION_KINDS;
  protected readonly texts = RELATION_KIND_TEXTS;
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    afterNextRender(() => {
      const dialog = this.dialog().nativeElement;
      // jsdom has no modal dialogs.
      if (dialog.showModal) dialog.showModal();
      else dialog.setAttribute('open', '');
      this.options()[0]?.focus();
    });
  }

  protected choose(kind: RelationKind): void {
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
    const options = this.options();
    const at = options.indexOf(document.activeElement as HTMLElement);
    options[(at + step + options.length) % options.length]?.focus();
  }

  private options(): HTMLElement[] {
    return [...this.dialog().nativeElement.querySelectorAll<HTMLElement>('.kind')];
  }

  /** Closing gives the focus back to where it was. */
  private close(): void {
    this.dialog().nativeElement.close?.();
  }
}
