import { type Marker, markerDefs, OPEN_ARROW } from '@gravionlabs/cartouche-drawing';
import type { Relation, RelationKind } from './model';

// The ends of the relations of UML, once: the SVG and the canvas draw the same.

export type ClassMarker = Marker;

/**
 * The diamonds and `arrow-start` lie at the start of a line, the others at its end; all with
 * `orient="auto"`.
 */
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
  // `arrow` mirrored, so that it points back at the class the line starts at.
  'arrow-start': { ...OPEN_ARROW, refX: 1, path: 'M11 1 L1 6 L11 11' },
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
 * The ends of one relation: those of its kind, and for an association an open arrowhead at each
 * navigable end.
 */
export function classRelationStyle({
  kind,
  navigable,
}: Pick<Relation, 'kind' | 'navigable'>): RelationStyle {
  const style = CLASS_RELATION_STYLES[kind];
  if (kind !== 'association' || !navigable) return style;
  return {
    ...style,
    ...(navigable !== 'to' && { start: 'arrow-start' }),
    ...(navigable !== 'from' && { end: 'arrow' }),
  };
}

/**
 * The `<marker>` elements of the ends, for a `<defs>`. The id of each is `idPrefix`, then `uml-` and
 * its name. The colors are any CSS or SVG paint. With `relations`, `arrow-start` is left out unless
 * one of them uses it, so that the picture of any other diagram does not change.
 */
export function classMarkerDefs(
  idPrefix: string,
  colors: { readonly line: string; readonly hollow: string },
  relations?: readonly Pick<Relation, 'kind' | 'navigable'>[],
): string {
  const markers: Record<string, ClassMarker> = { ...CLASS_MARKERS };
  if (relations?.every((r) => classRelationStyle(r).start !== 'arrow-start')) {
    delete markers['arrow-start'];
  }
  return markerDefs(markers, idPrefix, colors);
}
