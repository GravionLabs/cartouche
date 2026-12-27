import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  DOCUMENT,
  inject,
  Injectable,
  signal,
} from '@angular/core';
import {
  GRID_SIZES,
  GridPreference,
  type GridSize,
  Theme,
  THEME_CHOICES,
  type ThemeChoice,
} from '@gravionlabs/cartouche-editor';
import { HxSettingsRegistry, HxSettingsView } from '@gravionlabs/helix-app';
import { HxButton } from '@gravionlabs/helix-ui';

/** Below this width of the window the list of pages and a page are not shown side by side. */
const NARROW_BELOW = 600;

const APPEARANCE = 'appearance';
/** The group of Helix that every registry has. */
const GROUP = 'appearance-behavior';

const THEME_LABELS: Record<ThemeChoice, string> = {
  system: 'System theme',
  light: 'Light theme',
  dark: 'Dark theme',
  'high-contrast': 'High contrast',
};
const GRID_LABELS: Record<GridSize, string> = { dense: 'Dense', normal: 'Normal', wide: 'Wide' };

/** The page last shown, which the tab shows again. */
@Injectable({ providedIn: 'root' })
export class SettingsPageState {
  readonly page = signal(APPEARANCE);
}

/**
 * The settings, as pages of `HxSettingsRegistry` over the stores that the editor has (ADR 0016):
 * the theme of `Theme` and the grid of `GridPreference`.
 */
@Component({
  selector: 'app-settings-page',
  imports: [HxButton, HxSettingsView],
  host: { '(window:resize)': 'measure()' },
  template: `
    @if (narrow() && state.page() !== '') {
      <button hx-button type="button" variant="text" data-back (click)="state.page.set('')">
        All settings
      </button>
    }
    <hx-settings-view [narrow]="narrow()" [(page)]="state.page" />
  `,
  styles: `
    :host {
      display: flex;
      flex: 1;
      flex-direction: column;
      align-items: stretch;
      min-height: 0;
    }
    button {
      align-self: flex-start;
    }
    hx-settings-view {
      flex: 1;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPage {
  protected readonly state = inject(SettingsPageState);
  private readonly window = inject(DOCUMENT).defaultView!;
  protected readonly narrow = signal(this.window.innerWidth < NARROW_BELOW);

  constructor() {
    const theme = inject(Theme);
    const grid = inject(GridPreference);
    const registry = inject(HxSettingsRegistry);
    const remove = [
      registry.registerPage({
        id: APPEARANCE,
        group: GROUP,
        title: 'Appearance',
        order: 0,
        sections: () => [
          {
            id: 'theme',
            items: [
              {
                id: 'theme',
                kind: 'select',
                label: 'Theme',
                description: 'System theme follows the colors and contrast of the system.',
                options: THEME_CHOICES.map((value) => ({ value, label: THEME_LABELS[value] })),
                get: () => theme.choice(),
                set: (value) => theme.choose(value as ThemeChoice),
              },
            ],
          },
        ],
      }),
      registry.registerPage({
        id: 'editor',
        group: GROUP,
        title: 'Editor',
        order: 1,
        sections: () => [
          {
            id: 'grid',
            title: 'Grid',
            items: [
              {
                id: 'grid-shown',
                kind: 'toggle',
                label: 'Show grid',
                get: () => grid.shown(),
                set: (shown) => grid.setShown(shown),
              },
              {
                id: 'grid-size',
                kind: 'select',
                label: 'Grid size',
                options: GRID_SIZES.map((value) => ({ value, label: GRID_LABELS[value] })),
                get: () => grid.size(),
                set: (value) => grid.setSize(value as GridSize),
              },
            ],
          },
        ],
      }),
    ];
    inject(DestroyRef).onDestroy(() => remove.forEach((one) => one()));
  }

  protected measure(): void {
    const narrow = this.window.innerWidth < NARROW_BELOW;
    // Side by side again there is a page to show.
    if (!narrow && this.state.page() === '') this.state.page.set(APPEARANCE);
    this.narrow.set(narrow);
  }
}
