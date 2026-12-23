// The texts of states and transitions that the drawing and the exporters write.

import type { State, Transition } from './model';
import { activityTexts } from './size';

/** The description and then the activities, each as `entry / …`, `do / …` and `exit / …`. */
export function stateTexts(state: State): string[] {
  return [...(state.description ? [state.description] : []), ...activityTexts(state)];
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

/** `trigger [guard] / action`, with the parts that are set; empty without any. */
export const transitionText = (transition: Transition): string =>
  transitionLabel(transition, (value) => value);
