import type { State, StateType } from '@gravionlabs/cartouche-uml';

/** What a state of each type is called. */
export const TYPE_TEXTS: Readonly<Record<StateType, string>> = {
  state: 'State',
  initial: 'Start',
  final: 'End',
  choice: 'Choice',
  fork: 'Fork',
  join: 'Join',
  history: 'History',
};

/** A name on one line; a pseudostate without one goes by its type. */
export const stateName = ({ name, type }: State): string =>
  name?.replace(/\s*\n\s*/g, ' ') || TYPE_TEXTS[type];
