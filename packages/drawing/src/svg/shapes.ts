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

/** The bar of a fork or a join, which fills the box. */
export function bar({ x, y, width, height }: Rect, fill: string): string {
  return `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="2" fill="${fill}"/>`;
}

/** The label of a line: its rows, centered around `x`, on the background so that no line shows through. */
export function lineLabel(
  text: string,
  x: number,
  box: Rect,
  lineHeight: number,
  theme: SvgTheme,
  fill: string = theme.text,
): string {
  const rows = textLines(text, x, box.y, lineHeight, {
    size: 12,
    fill,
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

/** The stick figure of an actor, around its center, 16 wide and 24 high; for a `<path>` without fill. */
export const ACTOR_FIGURE = 'M-4 -8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M0 -4V4M-8 -1H8M-7 12L0 4L7 12';

/** The `d` of a diamond that fills the box, its corners in the middle of the sides. */
export function diamond({ x, y, width, height }: Rect): string {
  const [cx, cy] = [num(x + width / 2), num(y + height / 2)];
  return `M${cx} ${num(y)}L${num(x + width)} ${cy}L${cx} ${num(y + height)}L${num(x)} ${cy}Z`;
}

/**
 * An upright cylinder that fills the box, its ends `lid` high above and below their middle: the
 * `body` to fill and the `rim`, the front half of the upper end.
 */
export function cylinder(
  { x, y, width, height }: Rect,
  lid: number,
): { readonly body: string; readonly rim: string } {
  const right = x + width;
  const bottom = y + height;
  const half = `${num(width / 2)} ${num(lid)}`;
  const top = `M${num(x)} ${num(y + lid)}A${half} 0 0`;
  return {
    body: `${top} 1 ${num(right)} ${num(y + lid)}V${num(bottom - lid)}A${half} 0 0 1 ${num(x)} ${num(bottom - lid)}Z`,
    rim: `${top} 0 ${num(right)} ${num(y + lid)}`,
  };
}
