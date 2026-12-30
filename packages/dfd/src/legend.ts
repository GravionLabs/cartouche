// The legend: what the shapes and lines of a diagram mean.

import { SHAPE_LEGEND, shapeLegendBox } from '@gravionlabs/cartouche-drawing';
import type { Point, Rect } from '@gravionlabs/cartouche-format';
import type { DataFlowElementType } from './model';

const NAMES = {
  external: 'External entity',
  process: 'Process',
  store: 'Data store',
  boundary: 'Trust boundary',
  flow: 'Data flow',
  crossing: 'Data flow across a trust boundary',
} as const satisfies Record<DataFlowElementType | 'flow' | 'crossing', string>;

/** What the legend tells apart: the types of elements, and flows that cross a boundary or none. */
export type DataFlowLook = keyof typeof NAMES;

/** The measures and the title of the legend, for whoever draws it. */
export const DATA_FLOW_LEGEND = SHAPE_LEGEND;

export interface DataFlowLegend {
  /** The room of the whole legend. */
  readonly box: Rect;
  readonly entries: readonly { readonly look: DataFlowLook; readonly text: string }[];
}

/** The legend with its top left corner at a point: one entry for each look that is drawn. */
export function legendAt(at: Point, drawn: ReadonlySet<DataFlowLook>): DataFlowLegend {
  const entries = (Object.keys(NAMES) as DataFlowLook[])
    .filter((look) => drawn.has(look))
    .map((look) => ({ look, text: NAMES[look] }));
  return {
    box: shapeLegendBox(
      at,
      entries.map(({ text }) => text),
    ),
    entries,
  };
}
