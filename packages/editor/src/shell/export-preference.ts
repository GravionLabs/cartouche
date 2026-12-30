import { computed, inject, Injectable, signal } from '@angular/core';
import type { SvgOptions } from '@gravionlabs/cartouche-format';
import { PNG_SCALE } from '@gravionlabs/cartouche-format/png-size';
import { DeviceStorage } from '../documents/device-storage';
import type { PngOptions } from './png';

export const EXPORT_THEMES = ['light', 'dark', 'auto'] as const;
export type ExportTheme = (typeof EXPORT_THEMES)[number];
export const EXPORT_BACKGROUNDS = ['color', 'none'] as const;
export type ExportBackground = (typeof EXPORT_BACKGROUNDS)[number];
export const EXPORT_SCALES = [1, 2, 3, 4] as const;
export type ExportScale = (typeof EXPORT_SCALES)[number];

export const EXPORT_THEME_STORAGE_KEY = 'cartouche-export-theme';
export const EXPORT_BACKGROUND_STORAGE_KEY = 'cartouche-export-background';
export const EXPORT_SCALE_STORAGE_KEY = 'cartouche-export-scale';

/**
 * How a diagram is drawn for a download or a copy: theme, background and the scale of a PNG. A choice
 * of the user on this device and no part of a file; all documents share it. Anything unreadable is a
 * light picture on its background, its PNG at `PNG_SCALE`. It does not follow the theme of the editor.
 */
@Injectable({ providedIn: 'root' })
export class ExportPreference {
  private readonly storage = inject(DeviceStorage);
  private readonly chosenTheme = signal(
    read(this.storage, EXPORT_THEME_STORAGE_KEY, EXPORT_THEMES, 'light'),
  );
  private readonly chosenBackground = signal(
    read(this.storage, EXPORT_BACKGROUND_STORAGE_KEY, EXPORT_BACKGROUNDS, 'color'),
  );
  private readonly chosenScale = signal(
    read(this.storage, EXPORT_SCALE_STORAGE_KEY, EXPORT_SCALES, PNG_SCALE),
  );

  readonly theme = this.chosenTheme.asReadonly();
  readonly background = this.chosenBackground.asReadonly();
  readonly scale = this.chosenScale.asReadonly();

  /** How an SVG is drawn. */
  readonly svgOptions = computed<SvgOptions>(() => this.drawn(this.chosenTheme()));
  /** How the SVG is drawn that a PNG is made of: a PNG has one theme, so automatic is light. */
  readonly pictureOptions = computed<SvgOptions>(() => {
    const theme = this.chosenTheme();
    return this.drawn(theme === 'auto' ? 'light' : theme);
  });
  /** How the PNG is made of that drawing. */
  readonly pngOptions = computed<PngOptions>(() => ({
    scale: this.chosenScale(),
    onWhite: this.chosenBackground() === 'color' && this.chosenTheme() !== 'dark',
  }));

  setTheme(theme: ExportTheme): void {
    this.chosenTheme.set(theme);
    this.storage.write(EXPORT_THEME_STORAGE_KEY, theme);
  }

  setBackground(background: ExportBackground): void {
    this.chosenBackground.set(background);
    this.storage.write(EXPORT_BACKGROUND_STORAGE_KEY, background);
  }

  setScale(scale: ExportScale): void {
    this.chosenScale.set(scale);
    this.storage.write(EXPORT_SCALE_STORAGE_KEY, String(scale));
  }

  private drawn(theme: ExportTheme): SvgOptions {
    return { theme, ...(this.chosenBackground() === 'none' && { background: 'none' as const }) };
  }
}

function read<T extends string | number>(
  storage: DeviceStorage,
  key: string,
  values: readonly T[],
  fallback: T,
): T {
  const stored = storage.read(key);
  return values.find((value) => String(value) === stored) ?? fallback;
}
