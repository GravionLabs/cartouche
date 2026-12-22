import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { HxButton, HxTooltip } from '@gravionlabs/helix-ui';
import { Icon, type IconName } from './icon';

const ITEMS = '[role^=menuitem]';

/**
 * A button of the toolbar with a menu above it. The items are put inside, as buttons with the role
 * `menuitem`, `menuitemradio` or `menuitemcheckbox`. Arrows move between them; Escape, a press
 * elsewhere and leaving with Tab close it.
 */
@Component({
  selector: 'cx-toolbar-menu',
  imports: [HxButton, HxTooltip, Icon],
  host: {
    '(keydown)': 'onKey($event)',
    '(focusout)': 'onFocusOut($event)',
    '(document:pointerdown)': 'closeOutside($event)',
  },
  template: `
    <button
      #toggle
      hx-button
      type="button"
      variant="text"
      severity="secondary"
      iconOnly
      class="tool"
      aria-haspopup="menu"
      [attr.data-action]="action()"
      [attr.data-on]="on() ? '' : null"
      [attr.aria-expanded]="open()"
      [attr.aria-label]="summary()"
      [hx-tooltip]="summary()"
      hxTooltipPosition="top"
      (click)="open() ? close() : show()"
    >
      <cx-icon [name]="icon()" />
    </button>
    @if (open()) {
      <div class="panel" role="menu" [attr.aria-label]="label()">
        <ng-content />
      </div>
    }
  `,
  styleUrls: ['./tool-button.css', './toolbar-menu.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolbarMenu {
  /** The name of the menu. */
  readonly label = input.required<string>();
  /** The name of the button, also shown in its tooltip. */
  readonly summary = input.required<string>();
  readonly icon = input.required<IconName>();
  readonly action = input.required<string>();
  /** The setting behind the menu is on; `summary` has to say so. */
  readonly on = input(false);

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
