import type { SvgOptions } from '@gravionlabs/cartouche-format';
import { lightDarkOf } from './light-dark';

// The Helix tokens (`tokens.css` of `@gravionlabs/helix-ui`), written out: an exported file has no
// CSS variables to resolve, so it must carry plain colors.

export interface SvgTheme {
  /** `--h-surface-panel` */
  readonly background: string;
  /** `--h-surface-card` */
  readonly card: string;
  /** `--h-content-border-color` */
  readonly border: string;
  /** `--h-text-color` */
  readonly text: string;
  /** `--h-text-muted-color`: also the lines of relations. */
  readonly muted: string;
  /** `--h-primary-color`: the accent of what has no color of its own. */
  readonly primary: string;
}

const LIGHT: SvgTheme = {
  background: '#ffffff',
  card: '#ffffff',
  border: '#e2e2e3',
  text: '#3c3c43',
  muted: '#67676c',
  primary: '#555dad',
};

const DARK: SvgTheme = {
  background: '#1b1b1f',
  card: '#202127',
  border: '#2e2e32',
  text: '#dfdfd6',
  muted: '#98989f',
  primary: '#8a94ce',
};

/** The colors of `auto` are for `fill` and `stroke` only, where `svgDocument` replaces them. */
export const THEMES: Readonly<Record<NonNullable<SvgOptions['theme']>, SvgTheme>> = {
  light: LIGHT,
  dark: DARK,
  auto: lightDarkOf(LIGHT, DARK),
};

/** `--h-font-family-sans` */
export const FONT = "'Inter Variable', Inter, ui-sans-serif, system-ui, sans-serif";
