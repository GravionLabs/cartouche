import { computed, DestroyRef, DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';

/** A theme that can be in effect. */
export type ThemeName = 'light' | 'dark' | 'high-contrast';
/** What the user can choose: a theme, or to follow the system. */
export type ThemeChoice = 'system' | ThemeName;

export const THEME_CHOICES: readonly ThemeChoice[] = ['system', 'light', 'dark', 'high-contrast'];

/**
 * Where the choice is remembered in `localStorage`. A program that must not flash reads it before the
 * first paint, as `apps/web/public/theme-boot.js` does.
 */
export const THEME_STORAGE_KEY = 'cartouche-theme';

/**
 * The theme of the editor. Without a choice it follows `prefers-contrast` and then
 * `prefers-color-scheme`. A choice of the user is remembered.
 *
 * A host that has a theme of its own, such as VS Code, passes it with {@link setHostTheme}; it wins
 * over the choice and the system and is not remembered.
 *
 * The theme shows as classes on `<html>`: `app-dark` (the dark tokens of Helix, also under high
 * contrast) and `app-high-contrast`. A program includes `theme.css` of this package for the latter.
 */
@Injectable({ providedIn: 'root' })
export class Theme {
  private readonly document = inject(DOCUMENT);
  private readonly moreContrast = this.matches('(prefers-contrast: more)');
  private readonly dark = this.matches('(prefers-color-scheme: dark)');
  private readonly host = signal<ThemeName | null>(null);
  private readonly chosen = signal(this.remembered());

  readonly choice = this.chosen.asReadonly();

  /** The theme in effect. */
  readonly name = computed<ThemeName>(() => {
    const host = this.host();
    if (host) return host;
    const choice = this.chosen();
    if (choice !== 'system') return choice;
    if (this.moreContrast()) return 'high-contrast';
    return this.dark() ? 'dark' : 'light';
  });

  constructor() {
    effect(() => {
      const name = this.name();
      const classes = this.document.documentElement.classList;
      classes.toggle('app-dark', name !== 'light');
      classes.toggle('app-high-contrast', name === 'high-contrast');
    });
  }

  /** The choice of the user. */
  choose(choice: ThemeChoice): void {
    this.chosen.set(choice);
    try {
      this.document.defaultView?.localStorage.setItem(THEME_STORAGE_KEY, choice);
    } catch {
      // Storage is blocked or full: the choice holds until the reload.
    }
  }

  /** The theme of the surroundings; `null` hands the decision back to the user and the system. */
  setHostTheme(theme: ThemeName | null): void {
    this.host.set(theme);
  }

  private remembered(): ThemeChoice {
    try {
      const value = this.document.defaultView?.localStorage.getItem(THEME_STORAGE_KEY);
      return THEME_CHOICES.find((choice) => choice === value) ?? 'system';
    } catch {
      return 'system';
    }
  }

  /** A media query as a signal. */
  private matches(query: string) {
    const media = this.document.defaultView?.matchMedia?.(query);
    const matches = signal(media?.matches ?? false);
    const update = (event: MediaQueryListEvent) => matches.set(event.matches);
    media?.addEventListener('change', update);
    inject(DestroyRef).onDestroy(() => media?.removeEventListener('change', update));
    return matches.asReadonly();
  }
}
