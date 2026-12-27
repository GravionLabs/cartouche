import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import { HxButton, HxDialog, HxDialogFooter, HxField, HxInput } from '@gravionlabs/helix-ui';

/**
 * Asks for the new name of a file, without its ending, which stays. It is open for as long as it
 * exists.
 */
@Component({
  selector: 'app-rename-dialog',
  imports: [HxButton, HxDialog, HxDialogFooter, HxField, HxInput],
  template: `
    <hx-dialog
      [header]="'Rename “' + file() + '”'"
      size="sm"
      [visible]="true"
      (visibleChange)="$event || closed.emit()"
      (shown)="select()"
    >
      <hx-field label="Name" [hint]="'The ending ' + ending() + ' stays.'" [error]="refusal()">
        <input
          #field
          hx-input
          type="text"
          autocomplete="off"
          spellcheck="false"
          [value]="typed()"
          (input)="typed.set(field.value)"
          (keydown.enter)="submit($event)"
        />
      </hx-field>
      <button
        hxDialogFooter
        hx-button
        type="button"
        variant="text"
        severity="secondary"
        (click)="closed.emit()"
      >
        Cancel
      </button>
      <button hxDialogFooter hx-button type="button" data-rename (click)="submit($event)">
        Rename
      </button>
    </hx-dialog>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RenameDialog {
  /** The name of the file, with its ending. */
  readonly file = input.required<string>();
  readonly ending = input.required<string>();
  /** Why the name was refused. */
  readonly refusal = input<string | null>(null);
  readonly renamed = output<string>();
  readonly closed = output<void>();

  protected readonly typed = linkedSignal(() =>
    this.file().slice(0, this.file().length - this.ending().length),
  );

  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');

  /** The name is ready to be typed over. */
  protected select(): void {
    this.field()?.nativeElement.focus();
    this.field()?.nativeElement.select();
  }

  protected submit(event: Event): void {
    event.preventDefault();
    // A key held down since it opened the dialog renames nothing.
    if ((event as KeyboardEvent).repeat) return;
    this.renamed.emit(this.typed());
  }
}
