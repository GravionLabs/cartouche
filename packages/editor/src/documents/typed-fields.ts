import { DestroyRef, DOCUMENT, inject, Injectable } from '@angular/core';

type TextField = HTMLInputElement | HTMLTextAreaElement;

/**
 * Knows whether a field holds typed text it has not committed yet: most fields of the editor commit
 * when they are left or Enter is pressed. A field marked `data-commits-on-submit` starts empty and
 * commits only with its form, so any text in it counts. The search field commits nothing and does
 * not count.
 */
@Injectable({ providedIn: 'root' })
export class TypedFields {
  private readonly document = inject(DOCUMENT);
  private typed: EventTarget | null = null;
  /** What the focused field held before it was typed in. */
  private before: { readonly field: EventTarget; readonly value: string } | undefined;

  constructor() {
    const focused = (event: Event) => {
      if (isTextField(event.target)) this.note(event.target);
    };
    const input = (event: Event) => {
      const field = event.target;
      if (isTextField(field) && !field.closest('cx-find')) this.typed = field;
    };
    const changed = (event: Event) => {
      if (!isTextField(event.target)) return;
      if (this.typed === event.target) this.typed = null;
      this.note(event.target);
    };
    const listeners = [
      ['focusin', focused],
      ['input', input],
      ['change', changed],
    ] as const;
    // While capturing, so that a field that stops an event is seen too.
    for (const [type, listener] of listeners) {
      this.document.addEventListener(type, listener, true);
    }
    inject(DestroyRef).onDestroy(() => {
      for (const [type, listener] of listeners) {
        this.document.removeEventListener(type, listener, true);
      }
    });
  }

  /**
   * Whether text was typed and not committed: in the field that has the focus, or in a field that
   * commits only on submit, wherever the focus is.
   */
  waiting(): boolean {
    const forms = this.document.querySelectorAll<TextField>('[data-commits-on-submit]');
    if ([...forms].some((field) => field.value !== '')) return true;
    const field = this.document.activeElement;
    if (!isTextField(field) || field !== this.typed) return false;
    return this.before?.field !== field || this.before.value !== field.value;
  }

  private note(field: TextField): void {
    this.before = { field, value: field.value };
  }
}

function isTextField(element: unknown): element is TextField {
  return (
    element instanceof HTMLTextAreaElement ||
    (element instanceof HTMLInputElement && element.type === 'text')
  );
}
