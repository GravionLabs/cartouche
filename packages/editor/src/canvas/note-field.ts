import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';

/**
 * The text area of a note on the canvas. Its keys are for the text: none reaches the canvas, but those
 * that save or open, which also keep it.
 */
@Component({
  selector: 'cx-note-field',
  template: `
    <textarea
      #field
      class="cx-note-field"
      aria-label="Note text"
      [value]="text()"
      (keydown)="onKey($event)"
      (blur)="kept.emit(field.value)"
      data-preview="cxpreview"
      (cxpreview)="previewed.emit(field.value)"
      (pointerdown)="$event.stopPropagation()"
      (mousedown)="$event.stopPropagation()"
      (touchstart)="$event.stopPropagation()"
      (dblclick)="$event.stopPropagation()"
    ></textarea>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoteField {
  /** What the field starts with. */
  readonly text = input.required<string>();
  /** The field was left, with this text. */
  readonly kept = output<string>();
  /** As {@link kept}, by a key: the focus then goes back to the diagram. */
  readonly keptByKey = output<string>();
  /** The text is to be in the document, while the field stays. */
  readonly previewed = output<string>();
  /** Escape: the old text stays. */
  readonly givenUp = output();
  private readonly field = viewChild.required<ElementRef<HTMLTextAreaElement>>('field');

  constructor() {
    // Not in an effect, which may run before the field has its value: then nothing is selected.
    afterNextRender(() => {
      const field = this.field().nativeElement;
      // The canvas has brought it into view; the browser would scroll the drawing area instead.
      field.focus({ preventScroll: true });
      field.select();
    });
  }

  protected onKey(event: KeyboardEvent): void {
    const { key, ctrlKey, metaKey, isComposing } = event;
    const value = this.field().nativeElement.value;
    const command = ctrlKey || metaKey;
    if (command && ['s', 'o'].includes(key.toLowerCase())) {
      this.keptByKey.emit(value);
      return;
    }
    event.stopPropagation();
    if (isComposing) return;
    if (key === 'Escape') this.givenUp.emit();
    else if (key === 'Enter' && command) this.keptByKey.emit(value);
    else return;
    event.preventDefault();
  }
}
