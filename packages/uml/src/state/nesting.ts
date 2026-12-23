// States that lie in others: the shared nesting, with a `State` as the element.

import type { Nesting as NestingOf } from '../nested/nesting';
import type { State } from './model';

export { ancestorsOf, nestingOf } from '../nested/nesting';

/** Which states lie in which. */
export type Nesting<T extends State = State> = NestingOf<T>;
