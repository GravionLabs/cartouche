import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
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

/** Below this width of the tab the list of 240 px would leave a page less than 280 px beside it. */
const NARROW_BELOW = 520;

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
  protected readonly narrow = signal(false);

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
                id: 'grid-snap',
                kind: 'toggle',
                label: 'Snap to grid',
                description:
                  'A dragged element lands on the grid. Hold Alt at the release to skip.',
                get: () => grid.snap(),
                set: (snap) => grid.setSnap(snap),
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
    // The tab gets what the sidebar and the inspector leave, so the window says nothing of its width.
    const size = new ResizeObserver(([entry]) => this.measure(entry.contentRect.width));
    size.observe(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
    inject(DestroyRef).onDestroy(() => {
      size.disconnect();
      remove.forEach((one) => one());
    });
  }

  private measure(width: number): void {
    // A tab that is not laid out has no width to go by.
    if (width === 0) return;
    const narrow = width < NARROW_BELOW;
    // Side by side again there is a page to show.
    if (!narrow && this.state.page() === '') this.state.page.set(APPEARANCE);
    this.narrow.set(narrow);
  }
}
