import type { Transition } from './model';

/** `trigger [guard] / action`, with the parts that are set; empty without any. */
export const transitionText = ({ trigger, guard, action }: Transition): string =>
  [trigger, guard && `[${guard}]`, action && `/ ${action}`].filter(Boolean).join(' ');
