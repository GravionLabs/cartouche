// The crow's foot signs at the ends of the relationships, once: the SVG and the canvas draw the same.

import { type Marker, markerDefs } from '@gravionlabs/cartouche-drawing';
import type { Cardinality } from './model';

export type ErMarkerName = `${Cardinality}-${'start' | 'end'}`;

/** How far a sign reaches along its line from the card, and how wide it is across it. */
export const SIGN = { length: 24, across: 14 } as const;

/** The radius of the corners of a line. */
export const CORNER = 8;
/** How much of a line an end needs: the sign and the corner before it. */
export const END_ROOM = SIGN.length + CORNER;

/*
 * Each sign is drawn for the end of a line: the line comes from the left and the card is at x = 24.
 * The bars and the feet are pieces of two points, so filling them does nothing and only the circle is
 * hollow. The sign for the start of a line is the same one seen in a mirror.
 */
const PATHS: Readonly<Record<Cardinality, { readonly end: string; readonly start: string }>> = {
  one: { end: 'M13 1 L13 13 M18 1 L18 13', start: 'M11 1 L11 13 M6 1 L6 13' },
  'zero-or-one': {
    end: 'M3 7 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 Z M18 1 L18 13',
    start: 'M13 7 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 Z M6 1 L6 13',
  },
  many: {
    end: 'M10 1 L10 13 M13 7 L23 1 M13 7 L23 13',
    start: 'M14 1 L14 13 M11 7 L1 1 M11 7 L1 13',
  },
  'zero-or-many': {
    end: 'M3 7 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 Z M13 7 L23 1 M13 7 L23 13',
    start: 'M13 7 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 Z M11 7 L1 1 M11 7 L1 13',
  },
};

const marker = (path: string, refX: number): Marker => ({
  width: SIGN.length,
  height: SIGN.across,
  refX,
  refY: SIGN.across / 2,
  path,
  fill: 'hollow',
});

/** By cardinality and end; all with `orient="auto"`. */
export const ER_MARKERS = Object.fromEntries(
  Object.entries(PATHS).flatMap(([cardinality, { start, end }]) => [
    [`${cardinality}-start`, marker(start, 0)],
    [`${cardinality}-end`, marker(end, SIGN.length)],
  ]),
) as Readonly<Record<ErMarkerName, Marker>>;

/**
 * The `<marker>` elements of all signs, for a `<defs>`. The id of each is `idPrefix`, then `er-` and
 * its name. The colors are any CSS or SVG paint.
 */
export function erMarkerDefs(
  idPrefix: string,
  colors: { readonly line: string; readonly hollow: string },
): string {
  return markerDefs(ER_MARKERS, idPrefix, colors, 'er');
}
