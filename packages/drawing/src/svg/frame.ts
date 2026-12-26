// What the drawing of every kind of diagram with cards measures and cuts.

import type { Rect } from '@gravionlabs/cartouche-format';
import { characters, textSize } from '../text';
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
  // What is left of the width beside the ellipsis.
  let room = width - textSize('…').width;
  let kept = '';
  for (const character of characters(line)) {
    room -= character.width;
    if (room < 0) break;
    kept += character.text;
  }
  return `${kept.trimEnd()}…`;
}
