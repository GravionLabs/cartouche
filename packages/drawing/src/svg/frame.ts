// What the drawing of every kind of diagram with cards measures and cuts.

import type { Rect } from '@gravionlabs/cartouche-format';
import { textSize } from '../text';
import { MARGIN } from './document';

/** What the boxes take together; without any, nothing within the margin. */
export function viewOf(boxes: readonly Rect[]): Rect {
  if (boxes.length === 0) return { x: MARGIN, y: MARGIN, width: 0, height: 0 };
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y, width, height } of boxes) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + width);
    bottom = Math.max(bottom, y + height);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The text cut to a width, as `text-overflow: ellipsis` does. */
export function cut(value: string, width: number): string {
  const line = value.replace(/\s+/g, ' ');
  if (textSize(line).width <= width) return line;
  const characters = Array.from(line);
  const fitting = Math.max(0, Math.floor(width / textSize('x').width) - 1);
  return `${characters.slice(0, fitting).join('').trimEnd()}…`;
}
