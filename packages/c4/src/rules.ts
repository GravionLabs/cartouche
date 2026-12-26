// What may lie in what, and what a relation may connect; the findings and the edits share it.

import type { C4ElementType } from './model';

/** Only a boundary holds other elements. */
export const holdsElements = (type: C4ElementType): boolean => type === 'boundary';

/** A relation leads from and to what is no boundary. */
export const mayBeRelated = (type: C4ElementType): boolean => type !== 'boundary';
