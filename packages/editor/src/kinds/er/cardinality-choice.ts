import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';
import { CARDINALITIES, type Cardinalities, type Cardinality } from '@gravionlabs/cartouche-er';
import { HxButton } from '@gravionlabs/helix-ui';
import { CARDINALITY_TEXTS } from './cardinality-texts';

/** Asks how many of each entity a drawn relationship has: a modal dialog, one to many at first. */
@Component({
  selector: 'cx-cardinality-choice',
  imports: [HxButton],
  template: `
    <dialog
      #dialog
      aria-labelledby="cx-cardinality-choice-title"
      (keydown)="onKey($event)"
      (cancel)="cancel($event)"
    >
      <h2 id="cx-cardinality-choice-title">Relationship from {{ from() }} to {{ to() }}</h2>
      <form (submit)="choose($event, atFrom.value, atTo.value)">
        <label>
          <span>How many of {{ from() }}</span>
          <select #atFrom name="from">
            @for (option of options; track option) {
              <option [value]="option" [selected]="option === 'one'">{{ texts[option] }}</option>
            }
          </select>
        </label>
        <label>
          <span>How many of {{ to() }}</span>
          <select #atTo name="to">
            @for (option of options; track option) {
              <option [value]="option" [selected]="option === 'zero-or-many'">
                {{ texts[option] }}
              </option>
            }
          </select>
        </label>
        <div class="actions">
          <button hx-button type="button" class="cancel" (click)="cancel()">Cancel</button>
          <button hx-button type="submit" class="add">Add relationship</button>
        </div>
      </form>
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
    form,
    label {
      display: grid;
      gap: var(--h-space-2);
    }
    form {
      gap: var(--h-space-3);
      font-size: var(--h-font-size-sm);
    }
    select {
      min-height: 2rem;
      padding: 0 var(--h-space-2);
      font: inherit;
      color: var(--h-form-field-color);
      background: var(--h-form-field-background);
      border: 1px solid var(--h-content-border-color);
      border-radius: var(--h-border-radius-md);
    }
    select:focus-visible {
      outline: 2px solid var(--h-focus-ring-color);
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: var(--h-space-2);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CardinalityChoice {
  /** The names of the two entities. */
  readonly from = input.required<string>();
  readonly to = input.required<string>();
  readonly chosen = output<Cardinalities>();
  readonly cancelled = output<void>();

  protected readonly options = CARDINALITIES;
  protected readonly texts = CARDINALITY_TEXTS;
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    afterNextRender(() => {
      const dialog = this.dialog().nativeElement;
      // jsdom has no modal dialogs.
      if (dialog.showModal) dialog.showModal();
      else dialog.setAttribute('open', '');
      dialog.querySelector('select')?.focus();
    });
  }

  protected choose(event: Event, from: string, to: string): void {
    event.preventDefault();
    this.close();
    this.chosen.emit({ from: from as Cardinality, to: to as Cardinality });
  }

  protected cancel(event?: Event): void {
    event?.preventDefault();
    this.close();
    this.cancelled.emit();
  }

  protected onKey(event: KeyboardEvent): void {
    // Keys of the dialog are not for the editor behind it.
    event.stopPropagation();
    if (event.key === 'Escape') this.cancel(event);
  }

  /** Closing gives the focus back to where it was. */
  private close(): void {
    this.dialog().nativeElement.close?.();
  }
}
