// The texts of states and transitions that both exporters write.

import type { State, Transition } from './model';

/** The description and then the activities, each as `entry / …`, `do / …` and `exit / …`. */
export function stateTexts(state: State): string[] {
  return [
    state.description,
    state.entry && `entry / ${state.entry}`,
    state.do && `do / ${state.do}`,
    state.exit && `exit / ${state.exit}`,
  ].filter((value): value is string => Boolean(value));
}

/** `trigger [guard] / action` with the parts that are set, each written by `write`. */
export function transitionLabel(
  { trigger, guard, action }: Transition,
  write: (value: string) => string,
): string {
  return [trigger && write(trigger), guard && `[${write(guard)}]`, action && `/ ${write(action)}`]
    .filter(Boolean)
    .join(' ');
}
