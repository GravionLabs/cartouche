// The frame around the drawing of every kind of diagram.

import type { Rect } from '@gravionlabs/cartouche-format';
import { escapeXml, num } from './markup';
import { FONT, type SvgTheme } from './theme';

/** Room around a drawing. */
export const MARGIN = 24;

/**
 * A standalone SVG with the name as its title, the definitions and the parts on a background. `view`
 * is what the parts take; the margin comes on top.
 */
export function svgDocument(
  name: string,
  view: Rect,
  theme: SvgTheme,
  defs: string,
  parts: readonly string[],
): string {
  const x = num(view.x - MARGIN);
  const y = num(view.y - MARGIN);
  const width = num(view.width + 2 * MARGIN);
  const height = num(view.height + 2 * MARGIN);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}" font-family="${escapeXml(FONT)}" role="img">`,
    `<title>${escapeXml(name)}</title>`,
    '<defs>',
    defs,
    '</defs>',
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${theme.background}"/>`,
    ...parts,
    '</svg>',
    '',
  ].join('\n');
}
