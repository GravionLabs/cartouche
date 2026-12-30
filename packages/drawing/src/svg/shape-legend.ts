// The legend below a diagram: what its shapes and lines mean, each with a sample.

import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { textSize } from '../text';
import { rectElement, textElement } from './markup';
import type { SvgTheme } from './theme';

/** The measures of the legend, for whoever draws it. */
export const SHAPE_LEGEND = {
  padding: 12,
  row: 34,
  /** The sample, left of its name. */
  swatch: { width: 40, height: 28 },
  /** Between a sample and its name. */
  gap: 10,
  /** Between the diagram and the legend. */
  margin: 32,
  title: 'Legend',
} as const;

/** The room of a legend with its top left corner at a point; its title takes the first row. */
export function shapeLegendBox({ x, y }: Point, texts: readonly string[]): Rect {
  const { padding, row, swatch, gap } = SHAPE_LEGEND;
  return {
    x,
    y,
    width: 2 * padding + swatch.width + gap + textSize(texts.join('\n')).width,
    height: 2 * padding + (texts.length + 1) * row,
  };
}

/** The legend in its box; `sample` draws what an entry explains into the room given to it. */
export function shapeLegend<E extends { readonly text: string }>(
  box: Rect,
  entries: readonly E[],
  sample: (entry: E, box: Rect) => string,
  theme: SvgTheme,
): string {
  const { padding, row, swatch, gap, title } = SHAPE_LEGEND;
  const x = box.x + padding;
  const middle = (index: number) => box.y + padding + (index + 0.5) * row;
  const rows = entries.map((entry, index) => {
    const y = middle(index + 1);
    const name = textElement(entry.text, x + swatch.width + gap, y, { size: 12, fill: theme.text });
    return sample(entry, { x, y: y - swatch.height / 2, ...swatch }) + name;
  });
  const frame = rectElement(box, 6, `fill="${theme.background}" stroke="${theme.border}"`);
  const head = textElement(title, x, middle(0), { size: 13, weight: 700, fill: theme.text });
  return `<g>${frame}${head}${rows.join('')}</g>`;
}
