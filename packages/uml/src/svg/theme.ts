import type { NodeColor, SvgOptions } from '@gravionlabs/cartouche-format';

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

export const THEMES: Readonly<Record<NonNullable<SvgOptions['theme']>, SvgTheme>> = {
  light: {
    background: '#ffffff',
    card: '#ffffff',
    border: '#e2e2e3',
    text: '#3c3c43',
    muted: '#67676c',
    primary: '#555dad',
  },
  dark: {
    background: '#1b1b1f',
    card: '#202127',
    border: '#2e2e32',
    text: '#dfdfd6',
    muted: '#98989f',
    primary: '#8a94ce',
  },
};

/** `--h-<name>-500`, the same in light and dark. */
const PALETTE: Readonly<Record<string, string>> = {
  red: '#c76e67',
  orange: '#d48c67',
  amber: '#d9aa73',
  green: '#74b881',
  teal: '#6eaea3',
  blue: '#6187c5',
  purple: '#9973c7',
  pink: '#c87195',
} satisfies Record<Exclude<NodeColor, `#${string}`>, string>;

/** `--h-font-family-sans` */
export const FONT = "'Inter Variable', Inter, ui-sans-serif, system-ui, sans-serif";

/** The plain color of an accent; the primary one without. */
export function accentColor(color: NodeColor | undefined, theme: SvgTheme): string {
  if (!color) return theme.primary;
  return color.startsWith('#') ? color : (PALETTE[color] ?? theme.primary);
}
