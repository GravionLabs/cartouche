// Which elements lie in which trust boundary, for all that shows a diagram.

import { onlyInHolders } from '@gravionlabs/cartouche-format';
import type { DataFlowElement } from './model';
import { holdsElements } from './rules';

/**
 * The elements as they are shown: one lies only in a boundary, so a `parent` that names anything else
 * is left out. A circle of parents is left to `nestingOf`.
 */
export const inBoundaries = (elements: readonly DataFlowElement[]): readonly DataFlowElement[] =>
  onlyInHolders(elements, ({ type }) => holdsElements(type));
