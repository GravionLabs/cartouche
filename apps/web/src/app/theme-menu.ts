import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import {
  Icon,
  type IconName,
  Theme,
  THEME_CHOICES,
  type ThemeChoice,
} from '@gravionlabs/cartouche-editor';
import { HxButton } from '@gravionlabs/helix-ui';

const THEMES: Record<ThemeChoice, { readonly label: string; readonly icon: IconName }> = {
  system: { label: 'System theme', icon: 'systemTheme' },
  light: { label: 'Light theme', icon: 'lightTheme' },
  dark: { label: 'Dark theme', icon: 'darkTheme' },
  'high-contrast': { label: 'High contrast', icon: 'contrastTheme' },
};

/**
 * One button with the icon and name of the chosen theme, and a menu with all of them. Arrows, Home
 * and End move in the menu; Escape, a press elsewhere and leaving with Tab close it.
 */
@Component({
  selector: 'app-theme-menu',
  imports: [HxButton, Icon],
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
      aria-haspopup="menu"
      [attr.aria-expanded]="open()"
      [attr.aria-label]="'Theme: ' + current().label"
      [attr.title]="'Theme: ' + current().label"
      (click)="open() ? close() : show()"
    >
      <cx-icon [name]="current().icon" />
      <span class="cx-label">{{ current().label }}</span>
    </button>
    @if (open()) {
      <div class="panel" role="menu" aria-label="Theme">
        @for (choice of choices; track choice.value) {
          <button
            type="button"
            role="menuitemradio"
            tabindex="-1"
            [attr.aria-checked]="choice.value === theme.choice()"
            (click)="choose(choice.value)"
          >
            <cx-icon [name]="choice.icon" />
            {{ choice.label }}
          </button>
        }
      </div>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: flex;
      flex: none;
    }
    .panel {
      position: absolute;
      top: calc(100% + var(--h-space-1));
      right: 0;
      z-index: 10;
      width: max-content;
      padding: var(--h-space-2);
      color: var(--h-text-color);
      background: var(--h-surface-card);
      border: 1px solid var(--h-content-border-color);
      border-radius: var(--h-content-border-radius);
      box-shadow: var(--h-overlay-popover-shadow);
    }
    [role='menuitemradio'] {
      display: flex;
      align-items: center;
      gap: var(--h-space-2);
      width: 100%;
      padding: var(--h-space-1) var(--h-space-2);
      font: inherit;
      text-align: left;
      color: inherit;
      background: none;
      border: 0;
      border-radius: var(--h-content-border-radius);
      cursor: pointer;
    }
    [role='menuitemradio']:hover {
      background: var(--h-surface-hover);
    }
    [role='menuitemradio'][aria-checked='true'] {
      background: var(--h-highlight-background);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemeMenu {
  protected readonly theme = inject(Theme);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly toggle = viewChild.required<unknown, ElementRef<HTMLButtonElement>>('toggle', {
    read: ElementRef,
  });

  protected readonly choices = THEME_CHOICES.map((value) => ({ value, ...THEMES[value] }));
  protected readonly current = computed(() => THEMES[this.theme.choice()]);
  protected readonly open = signal(false);

  /** The chosen item takes the focus, so the arrows start from it. */
  protected show(): void {
    this.open.set(true);
    afterNextRender(() => this.items()[THEME_CHOICES.indexOf(this.theme.choice())]?.focus(), {
      injector: this.injector,
    });
  }

  protected close(): void {
    this.open.set(false);
  }

  protected choose(choice: ThemeChoice): void {
    this.theme.choose(choice);
    this.done();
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

  private done(): void {
    this.close();
    this.toggle().nativeElement.focus();
  }

  private items(): HTMLElement[] {
    return [...this.element.nativeElement.querySelectorAll<HTMLElement>('[role=menuitemradio]')];
  }
}
