// The accent of a class, in the plain colors an exported file needs.

import { type SvgTheme } from '@gravionlabs/cartouche-drawing';
import type { NodeColor } from '@gravionlabs/cartouche-format';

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

/** The plain color of an accent; the primary one without. */
export function accentColor(color: NodeColor | undefined, theme: SvgTheme): string {
  if (!color) return theme.primary;
  return color.startsWith('#') ? color : (PALETTE[color] ?? theme.primary);
}
