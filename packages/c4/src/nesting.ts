// Which elements lie in which boundary.

import { type Nesting, nestingOf as nestingIn } from '@gravionlabs/cartouche-drawing';
import type { C4Element } from './model';

/** Elements lie in boundaries only: a `parent` that is no boundary counts as none. */
export type C4Nesting = Nesting<C4Element>;

export const nestingOf = (elements: readonly C4Element[]): C4Nesting =>
  nestingIn(elements, ({ type }) => type === 'boundary');

/** Whether the element lies in the other one, directly or further in. */
export function liesIn({ parentOf }: C4Nesting, id: string, other: string): boolean {
  for (let at = parentOf.get(id); at !== undefined; at = parentOf.get(at)) {
    if (at === other) return true;
  }
  return false;
}
