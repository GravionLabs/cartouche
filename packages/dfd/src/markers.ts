import { type Marker, OPEN_ARROW } from '@gravionlabs/cartouche-drawing';

/** The ends of the flows, by name: the arrow of a flow that crosses a boundary is filled. */
export const DATA_FLOW_MARKERS = {
  arrow: OPEN_ARROW,
  crossing: {
    width: 14,
    height: 14,
    refX: 12,
    refY: 7,
    path: 'M1 1 L13 7 L1 13 Z',
    fill: 'line',
  },
} as const satisfies Record<string, Marker>;
