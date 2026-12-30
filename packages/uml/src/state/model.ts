// The model of a state diagram; docs/specs/state-diagram-format.md describes its file (ADR 0009).

import type {
  Annotation,
  Direction,
  NodeColor,
  Point,
  Spacing,
} from '@gravionlabs/cartouche-format';

export const STATE_DIAGRAM_KIND = 'state-diagram';

/** The version of the format that is written (ADR 0002, rule 3). */
export const STATE_DIAGRAM_VERSION = 1;

/**
 * A state, and the pseudostates: where a diagram or a state with others inside starts and ends, the
 * choice between ways by their guards, the fork and join that split a way and bring it together, and
 * the shallow history that enters a state again where it was left.
 */
export const STATE_TYPES = [
  'state',
  'initial',
  'final',
  'choice',
  'fork',
  'join',
  'history',
] as const;
export type StateType = (typeof STATE_TYPES)[number];

export interface StateDiagram {
  readonly kind: typeof STATE_DIAGRAM_KIND;
  readonly version: typeof STATE_DIAGRAM_VERSION;
  readonly name: string;
  readonly description?: string;
  readonly direction?: Direction;
  readonly spacing?: Spacing;
  /** Flat, also where states lie in others. */
  readonly states: readonly State[];
  readonly transitions: readonly Transition[];
  /** Notes and frames; absent rather than empty. */
  readonly annotations?: readonly Annotation[];
}

export interface State {
  readonly id: string;
  /** Always set here; the file leaves out `state`. */
  readonly type: StateType;
  /** A state of the type `state` has one. */
  readonly name?: string;
  readonly description?: string;
  readonly color?: NodeColor;
  /** Of the whole diagram, not relative to the parent. A state that others lie in has none. */
  readonly position?: Point;
  /** The id of the state this one lies in. */
  readonly parent?: string;
  /** What is done on entering. */
  readonly entry?: string;
  /** What is done while in the state. */
  readonly do?: string;
  /** What is done on leaving. */
  readonly exit?: string;
}

export interface Transition {
  readonly id: string;
  /** The id of a state. */
  readonly from: string;
  /** The id of a state. */
  readonly to: string;
  readonly trigger?: string;
  readonly guard?: string;
  readonly action?: string;
}
