// States that lie in others: the shared nesting, with a `State` as the element.

import type { Nesting as NestingOf } from '@gravionlabs/cartouche-format';
import type { State } from './model';

export { ancestorsOf, nestingOf } from '@gravionlabs/cartouche-format';

/** Which states lie in which. */
export type Nesting<T extends State = State> = NestingOf<T>;
