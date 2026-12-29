import { type Marker, OPEN_ARROW } from '@gravionlabs/cartouche-drawing';

/** The ends of the lines, by name. `arrow-start` is the arrow the other way round, for a start. */
export const FLOWCHART_MARKERS: Readonly<Record<'arrow' | 'arrow-start', Marker>> = {
  arrow: OPEN_ARROW,
  'arrow-start': { ...OPEN_ARROW, refX: 1, path: 'M11 1 L1 6 L11 11' },
};
