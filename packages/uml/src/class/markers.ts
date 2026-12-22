import { escapeXml } from '../svg/markup';
import type { RelationKind } from './model';

// The ends of the relations of UML, once: the SVG and the canvas draw the same.

export interface ClassMarker {
  readonly width: number;
  readonly height: number;
  /** The point of the marker that lies on the end of the line. */
  readonly refX: number;
  readonly refY: number;
  /** The `d` of its path, in the box of `width` and `height`. */
  readonly path: string;
  /** `line`: filled in the color of the line; `hollow`: in that of the background; `none`: open. */
  readonly fill: 'line' | 'hollow' | 'none';
}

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
  arrow: { width: 12, height: 12, refX: 11, refY: 6, path: 'M1 1 L11 6 L1 11', fill: 'none' },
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
  return Object.entries(CLASS_MARKERS)
    .map(([name, { width, height, refX, refY, path, fill }]) => {
      const paint = fill === 'none' ? 'none' : colors[fill];
      return (
        `<marker id="${escapeXml(idPrefix)}uml-${name}" viewBox="0 0 ${width} ${height}" refX="${refX}" refY="${refY}"` +
        ` markerWidth="${width}" markerHeight="${height}" markerUnits="userSpaceOnUse" orient="auto">` +
        `<path d="${path}" fill="${paint}" stroke="${colors.line}" stroke-width="1.5"/></marker>`
      );
    })
    .join('\n');
}
