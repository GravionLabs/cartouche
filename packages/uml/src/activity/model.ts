// The model of an activity diagram; docs/specs/activity-diagram-format.md describes its file (ADR 0010 and 0021).

import type {
  Annotation,
  Direction,
  NodeColor,
  Point,
  Spacing,
} from '@gravionlabs/cartouche-format';
import type { LaneSpans } from './lanes';

export const ACTIVITY_DIAGRAM_KIND = 'activity-diagram';

/** The version of the format that is written (ADR 0002, rule 3). */
export const ACTIVITY_DIAGRAM_VERSION = 1;

/**
 * An action, where the flow starts and ends, the diamond that splits or merges it and the bar that
 * forks or joins it.
 */
export const ACTIVITY_NODE_TYPES = ['action', 'initial', 'final', 'decision', 'fork'] as const;
export type ActivityNodeType = (typeof ACTIVITY_NODE_TYPES)[number];

export interface ActivityDiagram {
  readonly kind: typeof ACTIVITY_DIAGRAM_KIND;
  readonly version: typeof ACTIVITY_DIAGRAM_VERSION;
  readonly name: string;
  readonly description?: string;
  readonly direction?: Direction;
  readonly spacing?: Spacing;
  /** In the order of the lanes; unset rather than empty. */
  readonly lanes?: readonly ActivityLane[];
  readonly nodes: readonly ActivityNode[];
  readonly flows: readonly ActivityFlow[];
  /** Notes and frames; absent rather than empty. */
  readonly annotations?: readonly Annotation[];
  /**
   * Where the lanes are across the flow, set only on a part that is drawn alone and never written:
   * the layout then takes these and moves no node into a lane.
   */
  readonly laneSpans?: LaneSpans;
}

export interface ActivityLane {
  readonly id: string;
  readonly name: string;
}

export interface ActivityNode {
  readonly id: string;
  /** Always set here; the file leaves out `action`. */
  readonly type: ActivityNodeType;
  /** An action has one, a decision may have one, the other types have none. */
  readonly name?: string;
  readonly description?: string;
  readonly color?: NodeColor;
  readonly position?: Point;
  /** The id of a lane. */
  readonly lane?: string;
}

export interface ActivityFlow {
  readonly id: string;
  /** The id of a node. */
  readonly from: string;
  /** The id of a node. */
  readonly to: string;
  /** The condition under which the flow is taken, without the square brackets. */
  readonly guard?: string;
}

/** Whether a node of this type may have a name; the reader refuses one on the others. */
export const mayHaveName = (type: ActivityNodeType): boolean =>
  type === 'action' || type === 'decision';
