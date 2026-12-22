import type { NodeColor } from '@gravionlabs/cartouche-format';

/** The color of the accent bar of a card, as the SVG draws it; the primary one without. */
export function accentOf(color: NodeColor | undefined): string {
  if (!color) return 'var(--h-primary-color)';
  return color.startsWith('#') ? color : `var(--h-${color}-500)`;
}
