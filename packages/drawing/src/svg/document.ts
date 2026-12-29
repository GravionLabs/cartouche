// The frame around the drawing of every kind of diagram.

import type { Rect, SvgOptions } from '@gravionlabs/cartouche-format';
import { escapeXml, num } from './markup';
import { FONT, type SvgTheme } from './theme';

/** Room around a drawing. */
export const MARGIN = 24;

export interface SvgHead {
  readonly name: string;
  readonly alternative: string;
  /** In front of the ids of the title and the description. */
  readonly idPrefix: string;
  /** As {@link SvgOptions.background}. */
  readonly background?: SvgOptions['background'];
}

/**
 * A standalone SVG with the name as its title, the text alternative as its description, the
 * definitions and the parts on a background, unless the head asks for none. `view` is what the parts
 * take; the margin comes on top.
 */
export function svgDocument(
  { name, alternative, idPrefix, background }: SvgHead,
  view: Rect,
  theme: SvgTheme,
  defs: string,
  parts: readonly string[],
): string {
  const x = num(view.x - MARGIN);
  const y = num(view.y - MARGIN);
  const width = num(view.width + 2 * MARGIN);
  const height = num(view.height + 2 * MARGIN);
  const title = `${escapeXml(idPrefix)}title`;
  const desc = `${escapeXml(idPrefix)}desc`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}" font-family="${escapeXml(FONT)}" role="img" aria-labelledby="${title}" aria-describedby="${desc}">`,
    `<title id="${title}">${escapeXml(name)}</title>`,
    `<desc id="${desc}">${escapeXml(alternative)}</desc>`,
    '<defs>',
    defs,
    '</defs>',
    ...(background === 'none'
      ? []
      : [
          `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${theme.background}"/>`,
        ]),
    ...parts,
    '</svg>',
    '',
  ].join('\n');
}
