import {
  afterNextRender,
  Directive,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';

const ITEMS = '[role^=menuitem]';

/**
 * What a button with a menu does, for the component that draws both: its template has the button as
 * `#toggle` and the items with a role `menuitem…` while `open()`. Arrows move between them; Escape,
 * a press elsewhere and leaving with Tab close the menu.
 */
@Directive({
  host: {
    '(keydown)': 'onKey($event)',
    '(focusout)': 'onFocusOut($event)',
    '(document:pointerdown)': 'closeOutside($event)',
  },
})
export abstract class MenuButton {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly toggle = viewChild.required<unknown, ElementRef<HTMLButtonElement>>('toggle', {
    read: ElementRef,
  });

  protected readonly open = signal(false);

  /** Closes the menu and gives the focus back to its button. */
  done(): void {
    this.close();
    this.toggle().nativeElement.focus();
  }

  protected close(): void {
    this.open.set(false);
  }

  /** The first checked item takes the focus, so the arrows start from it. */
  protected show(): void {
    this.open.set(true);
    afterNextRender(
      () => {
        const items = this.items();
        (items.find((item) => item.getAttribute('aria-checked') === 'true') ?? items[0])?.focus();
      },
      { injector: this.injector },
    );
  }

  protected onKey(event: KeyboardEvent): void {
    if (!this.open()) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.done();
      return;
    }
    const items = this.items();
    const at = items.indexOf(event.target as HTMLElement);
    const next = {
      ArrowDown: at + 1,
      ArrowUp: at < 0 ? -1 : at - 1,
      Home: 0,
      End: -1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    items.at(next % items.length)?.focus();
  }

  protected onFocusOut({ relatedTarget }: FocusEvent): void {
    if (relatedTarget && !this.element.nativeElement.contains(relatedTarget as Node)) this.close();
  }

  protected closeOutside(event: Event): void {
    if (!this.element.nativeElement.contains(event.target as Node)) this.close();
  }

  private items(): HTMLElement[] {
    return [...this.element.nativeElement.querySelectorAll<HTMLElement>(ITEMS)];
  }
}
