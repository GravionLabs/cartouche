import { OPEN_ARROW } from '@gravionlabs/cartouche-drawing';
import { CLASS_MARKERS } from '../class/markers';

/** The ends of the lines: `arrow` of `include` and `extend`, `triangle` of `generalization`. */
export const USE_CASE_MARKERS = { arrow: OPEN_ARROW, triangle: CLASS_MARKERS.triangle } as const;
