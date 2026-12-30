// Which elements lie in which boundary, for what shows a diagram.

import {
  ancestorsOf,
  type Nesting,
  nestingOf as nestingOfAll,
  onlyInHolders,
} from '@gravionlabs/cartouche-format';
import type { C4Element } from './model';
import { holdsElements } from './rules';

export type C4Nesting = Nesting<C4Element>;

/** As {@link nestingOfAll}, but an element lies only in a boundary: any other `parent` is ignored. */
export const nestingOf = (elements: readonly C4Element[]): C4Nesting =>
  nestingOfAll(onlyInHolders(elements, ({ type }) => holdsElements(type)));

/** Whether the element lies in the other one, directly or further in. */
export const liesIn = (nesting: C4Nesting, id: string, other: string): boolean =>
  ancestorsOf(nesting, id).includes(other);
