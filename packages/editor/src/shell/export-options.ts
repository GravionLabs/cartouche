import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { HxField, HxRadio } from '@gravionlabs/helix-ui';
import {
  EXPORT_BACKGROUNDS,
  EXPORT_SCALES,
  EXPORT_THEMES,
  type ExportBackground,
  ExportPreference,
  type ExportTheme,
} from './export-preference';

const THEME_NAMES: Readonly<Record<ExportTheme, string>> = {
  light: 'Light',
  dark: 'Dark',
  auto: 'Automatic',
};
const BACKGROUND_NAMES: Readonly<Record<ExportBackground, string>> = {
  color: 'Color',
  none: 'None',
};

/** The choices of the export menu: theme, background and the size of a PNG. */
@Component({
  selector: 'cx-export-options',
  imports: [HxField, HxRadio],
  template: `
    <hx-field
      group
      label="Theme"
      [hint]="preference.theme() === 'auto' ? 'Automatic is for SVG. A PNG is light.' : ''"
    >
      <div class="choices">
        @for (theme of themes; track theme) {
          <label>
            <input
              type="radio"
              hx-radio
              name="cx-export-theme"
              [value]="theme"
              [checked]="preference.theme() === theme"
              (change)="preference.setTheme(theme); chosen.emit()"
            />
            {{ themeNames[theme] }}
          </label>
        }
      </div>
    </hx-field>
    <hx-field group label="Background">
      <div class="choices">
        @for (background of backgrounds; track background) {
          <label>
            <input
              type="radio"
              hx-radio
              name="cx-export-background"
              [value]="background"
              [checked]="preference.background() === background"
              (change)="preference.setBackground(background); chosen.emit()"
            />
            {{ backgroundNames[background] }}
          </label>
        }
      </div>
    </hx-field>
    <hx-field group label="PNG size">
      <div class="choices">
        @for (scale of scales; track scale) {
          <label>
            <input
              type="radio"
              hx-radio
              name="cx-export-scale"
              [value]="scale"
              [checked]="preference.scale() === scale"
              (change)="preference.setScale(scale); chosen.emit()"
            />
            {{ scale }}×
          </label>
        }
      </div>
    </hx-field>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--h-space-2);
      padding: var(--h-space-1) var(--h-space-2) var(--h-space-2);
      border-bottom: 1px solid var(--h-content-border-color);
    }
    .choices {
      display: flex;
      flex-wrap: wrap;
      column-gap: var(--h-space-3);
    }
    label {
      display: inline-flex;
      align-items: center;
      gap: var(--h-space-1);
      min-height: 24px;
      cursor: pointer;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExportOptions {
  /** A choice was made. */
  readonly chosen = output();

  protected readonly preference = inject(ExportPreference);
  protected readonly themes = EXPORT_THEMES;
  protected readonly themeNames = THEME_NAMES;
  protected readonly backgrounds = EXPORT_BACKGROUNDS;
  protected readonly backgroundNames = BACKGROUND_NAMES;
  protected readonly scales = EXPORT_SCALES;
}
