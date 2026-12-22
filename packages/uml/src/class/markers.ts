import { type Marker, markerDefs, OPEN_ARROW } from '@gravionlabs/cartouche-drawing';
import type { RelationKind } from './model';

// The ends of the relations of UML, once: the SVG and the canvas draw the same.

export type ClassMarker = Marker;

/** The diamonds lie at the start of a line, the others at its end; all with `orient="auto"`. */
export const CLASS_MARKERS = {
  triangle: {
    width: 16,
    height: 14,
    refX: 15,
    refY: 7,
    path: 'M1 1 L15 7 L1 13 Z',
    fill: 'hollow',
  },
  arrow: OPEN_ARROW,
  'diamond-filled': {
    width: 18,
    height: 12,
    refX: 1,
    refY: 6,
    path: 'M1 6 L9 1 L17 6 L9 11 Z',
    fill: 'line',
  },
  'diamond-empty': {
    width: 18,
    height: 12,
    refX: 1,
    refY: 6,
    path: 'M1 6 L9 1 L17 6 L9 11 Z',
    fill: 'hollow',
  },
} as const satisfies Record<string, ClassMarker>;

export type ClassMarkerName = keyof typeof CLASS_MARKERS;

export interface RelationStyle {
  /** At the class `from`. */
  readonly start?: ClassMarkerName;
  /** At the class `to`. */
  readonly end?: ClassMarkerName;
  readonly dashed: boolean;
}

export const CLASS_RELATION_STYLES: Readonly<Record<RelationKind, RelationStyle>> = {
  association: { dashed: false },
  dependency: { end: 'arrow', dashed: true },
  inheritance: { end: 'triangle', dashed: false },
  aggregation: { start: 'diamond-empty', dashed: false },
  composition: { start: 'diamond-filled', dashed: false },
  realization: { end: 'triangle', dashed: true },
};

/**
 * The `<marker>` elements of all ends, for a `<defs>`. The id of each is `idPrefix`, then `uml-` and
 * its name. The colors are any CSS or SVG paint.
 */
export function classMarkerDefs(
  idPrefix: string,
  colors: { readonly line: string; readonly hollow: string },
): string {
  return markerDefs(CLASS_MARKERS, idPrefix, colors);
}
