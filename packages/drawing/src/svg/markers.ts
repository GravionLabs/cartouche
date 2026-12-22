// The ends of lines, for every kind of diagram.

import { escapeXml } from './markup';

export interface Marker {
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

export const OPEN_ARROW = {
  width: 12,
  height: 12,
  refX: 11,
  refY: 6,
  path: 'M1 1 L11 6 L1 11',
  fill: 'none',
} as const satisfies Marker;

/**
 * The `<marker>` elements, for a `<defs>`. The id of each is `idPrefix`, then `namespace`, `-` and its
 * name.
 * The colors are any CSS or SVG paint.
 */
export function markerDefs(
  markers: Readonly<Record<string, Marker>>,
  idPrefix: string,
  colors: { readonly line: string; readonly hollow: string },
  namespace = 'uml',
): string {
  return Object.entries(markers)
    .map(([name, { width, height, refX, refY, path, fill }]) => {
      const paint = fill === 'none' ? 'none' : colors[fill];
      return (
        `<marker id="${escapeXml(idPrefix)}${namespace}-${name}" viewBox="0 0 ${width} ${height}" refX="${refX}" refY="${refY}"` +
        ` markerWidth="${width}" markerHeight="${height}" markerUnits="userSpaceOnUse" orient="auto">` +
        `<path d="${path}" fill="${paint}" stroke="${colors.line}" stroke-width="1.5"/></marker>`
      );
    })
    .join('\n');
}

/** The attribute that puts a marker of `markerDefs` on one end of a line; nothing without a name. */
export const markerAttribute = (
  place: 'start' | 'end',
  name: string | undefined,
  idPrefix: string,
  namespace = 'uml',
): string => (name ? ` marker-${place}="url(#${escapeXml(idPrefix)}${namespace}-${name})"` : '');
