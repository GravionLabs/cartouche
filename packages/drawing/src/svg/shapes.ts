// Shapes more than one kind of diagram draws.

import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { num, textLines } from './markup';
import type { SvgTheme } from './theme';

/**
 * The dot where something starts, filled; where it ends a dot in a ring. It fills the box, which is
 * square.
 */
export function dot(box: Rect, fill: string, theme: SvgTheme, final: boolean): string {
  const cx = num(box.x + box.width / 2);
  const cy = num(box.y + box.height / 2);
  const radius = box.width / 2;
  const circle = (r: number, attributes: string) =>
    `<circle cx="${cx}" cy="${cy}" r="${num(r)}" ${attributes}/>`;
  return final
    ? circle(radius - 1, `fill="${theme.card}" stroke="${fill}" stroke-width="2"`) +
        circle(radius - 6, `fill="${fill}"`)
    : circle(radius, `fill="${fill}"`);
}

/** The label of a line: its rows, centered around `x`, on the background so that no line shows through. */
export function lineLabel(
  text: string,
  x: number,
  box: Rect,
  lineHeight: number,
  theme: SvgTheme,
): string {
  const rows = textLines(text, x, box.y, lineHeight, {
    size: 12,
    fill: theme.text,
    anchor: 'middle',
  });
  return `<g><rect x="${num(box.x)}" y="${num(box.y)}" width="${num(box.width)}" height="${num(box.height)}" rx="4" fill="${theme.background}"/>${rows}</g>`;
}

export type Side = 'top' | 'right' | 'bottom' | 'left';

/** The half circle around a required interface, on the side of `center` the line comes from. */
export function socket(center: Point, radius: number, side: Side, stroke: string): string {
  const { x, y } = center;
  const ends = {
    top: [x - radius, y, x + radius, y],
    right: [x, y - radius, x, y + radius],
    bottom: [x + radius, y, x - radius, y],
    left: [x, y + radius, x, y - radius],
  }[side] as [number, number, number, number];
  const [fromX, fromY, toX, toY] = ends;
  return `<path d="M${num(fromX)} ${num(fromY)}A${radius} ${radius} 0 0 1 ${num(toX)} ${num(toY)}" fill="none" stroke="${stroke}" stroke-width="1.5"/>`;
}
