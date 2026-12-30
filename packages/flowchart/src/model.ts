// The model of a flowchart; docs/specs/flowchart-format.md describes its file (ADR 0827).

import type {
  Annotated,
  Direction,
  NodeColor,
  Point,
  Spacing,
} from '@gravionlabs/cartouche-format';

export const FLOWCHART_KIND = 'flowchart';

/** The version of the format that is written (ADR 0002, rule 3). */
export const FLOWCHART_VERSION = 1;

/** A step of the flow, and a frame around others. */
export const FLOWCHART_NODE_TYPES = ['node', 'group'] as const;
export type FlowchartNodeType = (typeof FLOWCHART_NODE_TYPES)[number];

/** How a node is drawn. */
export const FLOWCHART_SHAPES = [
  'process',
  'decision',
  'terminator',
  'input-output',
  'database',
  'subprocess',
  'circle',
] as const;
export type FlowchartShape = (typeof FLOWCHART_SHAPES)[number];

/** How a line is drawn that is not solid. */
export const FLOWCHART_LINE_STYLES = ['dotted', 'thick'] as const;
export type FlowchartLineStyle = (typeof FLOWCHART_LINE_STYLES)[number];

/** The arrows of a line that does not have one at its end only. */
export const FLOWCHART_ARROWS = ['both', 'none'] as const;
export type FlowchartArrow = (typeof FLOWCHART_ARROWS)[number];

export interface Flowchart extends Annotated {
  readonly kind: typeof FLOWCHART_KIND;
  readonly version: typeof FLOWCHART_VERSION;
  readonly name: string;
  readonly description?: string;
  readonly direction?: Direction;
  readonly spacing?: Spacing;
  /** Nodes and groups. Flat, also where some lie in others. */
  readonly nodes: readonly FlowchartNode[];
  readonly lines: readonly FlowchartLine[];
}

export interface FlowchartNode {
  readonly id: string;
  /** Always set here; the file leaves out `node`. */
  readonly type: FlowchartNodeType;
  /** Not of a group. Absent rather than `process`. */
  readonly shape?: Exclude<FlowchartShape, 'process'>;
  readonly text: string;
  readonly color?: NodeColor;
  /** Of the whole diagram, not relative to the parent. A group that others lie in has none. */
  readonly position?: Point;
  /** The id of the group this one lies in. */
  readonly parent?: string;
}

export interface FlowchartLine {
  readonly id: string;
  /** The id of a node or a group. */
  readonly from: string;
  /** The id of a node or a group. */
  readonly to: string;
  readonly text?: string;
  /** Absent: solid. */
  readonly style?: FlowchartLineStyle;
  /** Absent: one arrow, at `to`. */
  readonly arrow?: FlowchartArrow;
}
