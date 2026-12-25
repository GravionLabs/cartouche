// How much room the texts of the relations between two classes need, for whoever places the cards.

import { textSize } from '@gravionlabs/cartouche-drawing';
import type { Size } from '@gravionlabs/cartouche-format';
import { CLASS_MARKERS, classRelationStyle } from './markers';
import type { Relation } from './model';

/** How far from its end a multiplicity starts, along a line that runs across and one that runs down. */
export const MULTIPLICITY_ALONG = { across: 20, down: 5 } as const;
/** How much of the line stays free at an end without a marker or a multiplicity. */
const BARE_END = 16;

/**
 * The room between two cards for the labels and multiplicities of the relations between them: `width`
 * for cards side by side, `height` for cards one above the other. Nothing without any such text.
 */
export function textRoom(relations: readonly Relation[]): Size {
  let labelWidth = 0;
  let labelHeight = 0;
  // The longest text at an end, across and down.
  let across = 0;
  let down = 0;
  for (const relation of relations) {
    const { label, multiplicity } = relation;
    if (label) {
      const size = textSize(label);
      labelWidth = Math.max(labelWidth, size.width);
      // Labels of several relations go one above the other.
      labelHeight += size.height;
      const { start, end } = classRelationStyle(relation);
      for (const marker of [start, end]) {
        const length = marker ? CLASS_MARKERS[marker].width : 0;
        across = Math.max(across, length, BARE_END);
        down = Math.max(down, length, BARE_END);
      }
    }
    for (const value of [multiplicity?.from, multiplicity?.to]) {
      if (!value) continue;
      const size = textSize(value.replace(/\s+/g, ' '));
      across = Math.max(across, MULTIPLICITY_ALONG.across + size.width);
      down = Math.max(down, MULTIPLICITY_ALONG.down + size.height);
    }
  }
  return { width: labelWidth + 2 * across, height: labelHeight + 2 * down };
}
