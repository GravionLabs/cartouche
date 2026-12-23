import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
} from '@angular/core';
import type { CardLine } from './class-changes';

const ITEMS = '[role=menuitem]';

/** Keys the diagram would act on, which belong to the buttons here. */
const OWN_KEYS = new Set([
  'Enter',
  ' ',
  'Escape',
  'Delete',
  'Backspace',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

/**
 * The bar below the selected class that adds lines to it. It hangs out of its card and takes no room
 * in it. A press on it leaves the focus where it is, so an open field is not left before the click.
 */
@Component({
  selector: 'cx-member-bar',
  host: {
    role: 'group',
    '[attr.aria-label]': "'Add to ' + name()",
    '(keydown)': 'onKey($event)',
    '(focusout)': 'onFocusOut($event)',
    '(pointerdown)': 'keep($event)',
    '(mousedown)': 'keep($event)',
    '(touchstart)': '$event.stopPropagation()',
    '(dblclick)': '$event.stopPropagation()',
    '(click)': '$event.stopPropagation()',
    '(document:pointerdown)': 'closeOutside($event)',
  },
  template: `
    <button type="button" data-add="attributes" (click)="choose('attributes')">Attribute</button>
    <button type="button" data-add="methods" (click)="choose('methods')">Method</button>
    <button
      type="button"
      class="more"
      aria-haspopup="menu"
      [attr.aria-expanded]="open()"
      (click)="toggle($event)"
    >
      More
    </button>
    @if (open()) {
      <div class="menu" role="menu" aria-label="More to add">
        <button type="button" role="menuitem" data-add="notes" (click)="choose('notes')">
          Note
        </button>
        @if (stereotype()) {
          <button
            type="button"
            role="menuitem"
            data-add="stereotype"
            (click)="choose('stereotype')"
          >
            Stereotype
          </button>
        }
        @if (value()) {
          <button type="button" role="menuitem" data-add="values" (click)="choose('values')">
            Value
          </button>
        }
      </div>
    }
  `,
  styleUrl: './member-bar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MemberBar {
  /** The name of the class. */
  readonly name = input.required<string>();
  /** A stereotype can be added. */
  readonly stereotype = input(false);
  /** A value can be added. */
  readonly value = input(false);

  readonly add = output<CardLine['part']>();
  /** Tab was pressed on the last button, or Shift+Tab on the first. */
  readonly tabbedOut = output<KeyboardEvent>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  protected readonly open = signal(false);

  protected choose(part: CardLine['part']): void {
    this.open.set(false);
    this.add.emit(part);
  }

  /** The menu takes the focus only when it was opened by key. */
  protected toggle(event: MouseEvent): void {
    this.open.update((open) => !open);
    if (!this.open() || event.detail !== 0) return;
    afterNextRender(() => this.items()[0]?.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  protected keep(event: Event): void {
    // Neither a drag of the card nor the focus.
    event.preventDefault();
    event.stopPropagation();
  }

  protected onKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    if (event.key === 'Tab') {
      const buttons = [...this.element.nativeElement.querySelectorAll('button')];
      const end = event.shiftKey ? buttons[0] : buttons.at(-1);
      if (target === end) this.tabbedOut.emit(event);
      return;
    }
    if (!OWN_KEYS.has(event.key)) return;
    // Enter and Space still press the button.
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      if (this.open()) {
        this.open.set(false);
        this.element.nativeElement.querySelector<HTMLElement>('.more')!.focus();
      } else {
        this.element.nativeElement.closest<HTMLElement>('f-flow')?.focus({ preventScroll: true });
      }
      return;
    }
    const items = this.items();
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step === undefined || items.length === 0) return;
    event.preventDefault();
    const at = items.indexOf(target);
    items.at((at < 0 ? 0 : at + step) % items.length)?.focus({ preventScroll: true });
  }

  protected onFocusOut({ relatedTarget }: FocusEvent): void {
    if (relatedTarget && !this.element.nativeElement.contains(relatedTarget as Node)) {
      this.open.set(false);
    }
  }

  protected closeOutside(event: Event): void {
    if (!this.element.nativeElement.contains(event.target as Node)) this.open.set(false);
  }

  private items(): HTMLElement[] {
    return [...this.element.nativeElement.querySelectorAll<HTMLElement>(ITEMS)];
  }
}
