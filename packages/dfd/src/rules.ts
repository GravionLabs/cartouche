// What may lie in what, and what a flow may connect; the findings and the edits share it.

import type { DataFlowElementType } from './model';

/** Only a trust boundary holds other elements. */
export const holdsElements = (type: DataFlowElementType): boolean => type === 'boundary';

/** A flow leads from and to what is no boundary. */
export const mayFlow = (type: DataFlowElementType): boolean => type !== 'boundary';

/**
 * Data moves only where a process works on it, so one end of a flow has to be one. Another flow is
 * a warning, not refused: it can be drawn and repaired.
 */
export const hasProcess = (from: DataFlowElementType, to: DataFlowElementType): boolean =>
  from === 'process' || to === 'process';
