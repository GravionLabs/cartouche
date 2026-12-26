import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import type { RenameInPlace } from './rename-in-place';

/** The field a name, or another text, is typed in on a canvas. */
@Component({
  selector: 'cx-rename-field',
  template: `
    <textarea
      #field
      class="rename"
      [attr.aria-label]="label()"
      [rows]="name().split('\\n').length"
      [value]="name()"
      (keydown)="rename().onFieldKey($event, elementId())"
      (blur)="rename().commit(elementId(), field.value)"
      data-preview="cxpreview"
      (cxpreview)="rename().preview(elementId(), field.value)"
      (pointerdown)="$event.stopPropagation()"
      (mousedown)="$event.stopPropagation()"
      (dblclick)="$event.stopPropagation()"
    ></textarea>
  `,
  styles: `
    cx-rename-field {
      display: block;
    }

    cx-rename-field .rename {
      box-sizing: border-box;
      display: block;
      width: 100%;
      min-width: 0;
      padding: 0 var(--h-space-1);
      resize: none;
      color: var(--h-form-field-color);
      background: var(--h-form-field-background);
      border: 1px solid var(--h-focus-ring-color);
      border-radius: var(--h-border-radius-md);
      font: inherit;
      line-height: inherit;
      font-weight: 600;
      text-align: inherit;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RenameField {
  readonly rename = input.required<RenameInPlace<unknown>>();
  readonly elementId = input.required<string>();
  readonly name = input.required<string>();
  /** What the field is called, where it holds another text than a name. */
  readonly label = input('Name');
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
}
