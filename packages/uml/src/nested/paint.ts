// How the drawing of two states of a diagram with nested elements shows its marks: on the border of
// an element, and beside the line of a link.

import {
  BADGE,
  badge,
  type Drawn,
  type Mark,
  middle,
  outline,
  type Paint,
  type SvgTheme,
} from '@gravionlabs/cartouche-drawing';
import type { Point, Rect } from '@gravionlabs/cartouche-format';

/** Muted for what a comparison does not mark. */
export const textColor = (theme: SvgTheme, element: object, paint?: Paint): string =>
  paint && !paint.marks.get(element) ? theme.muted : theme.text;

/** The border of a mark with its sign in the upper left corner. */
export function marked(
  mark: Mark,
  box: Rect,
  radius: number,
  theme: SvgTheme,
  { colors }: Paint,
): Drawn {
  const { x, y, width, height } = box;
  return {
    svg: outline(mark, box, radius, colors) + badge(mark, x, y, colors, theme),
    box: {
      x: x - BADGE,
      y: y - BADGE,
      width: width + BADGE,
      height: height + BADGE,
    },
  };
}

/** A badge for each marked line, beside its label or else in the middle of the line. */
export function lineBadges(
  lines: readonly {
    readonly link: object;
    readonly points: readonly Point[];
    readonly label?: Rect;
  }[],
  theme: SvgTheme,
  { marks, colors }: Paint,
): Drawn[] {
  return lines.flatMap(({ link, points, label }) => {
    const mark = marks.get(link);
    if (!mark) return [];
    const { x, y } = label ? { x: label.x - BADGE, y: label.y + label.height / 2 } : middle(points);
    const box = {
      x: x - BADGE,
      y: y - BADGE,
      width: 2 * BADGE,
      height: 2 * BADGE,
    };
    return [{ svg: badge(mark, x, y, colors, theme), box }];
  });
}
