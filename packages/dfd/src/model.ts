// The model of a data flow diagram; docs/specs/data-flow-diagram-format.md describes its file (ADR 0928).

import type {
  Annotated,
  Direction,
  NodeColor,
  Point,
  Spacing,
} from '@gravionlabs/cartouche-format';

export const DATA_FLOW_DIAGRAM_KIND = 'data-flow-diagram';

/** The version of the format that is written (ADR 0002, rule 3). */
export const DATA_FLOW_DIAGRAM_VERSION = 1;

/**
 * Someone or something outside that sends or receives data, what works on data, where data rests,
 * and a trust boundary around others.
 */
export const DATA_FLOW_ELEMENT_TYPES = ['external', 'process', 'store', 'boundary'] as const;
export type DataFlowElementType = (typeof DATA_FLOW_ELEMENT_TYPES)[number];

export interface DataFlowDiagram extends Annotated {
  readonly kind: typeof DATA_FLOW_DIAGRAM_KIND;
  readonly version: typeof DATA_FLOW_DIAGRAM_VERSION;
  readonly name: string;
  readonly description?: string;
  readonly direction?: Direction;
  readonly spacing?: Spacing;
  /** Flat, also where elements lie in boundaries. */
  readonly elements: readonly DataFlowElement[];
  readonly flows: readonly DataFlow[];
}

export interface DataFlowElement {
  readonly id: string;
  /** Always set here; the file leaves out `process`. */
  readonly type: DataFlowElementType;
  readonly name: string;
  readonly description?: string;
  readonly color?: NodeColor;
  /** Of the whole diagram, not relative to the parent. A boundary that others lie in has none. */
  readonly position?: Point;
  /** The id of the boundary this one lies in. */
  readonly parent?: string;
}

export interface DataFlow {
  readonly id: string;
  /** The id of an element. */
  readonly from: string;
  /** The id of an element. */
  readonly to: string;
  /** The data it carries. */
  readonly text?: string;
  /** How the data is sent, such as HTTPS. */
  readonly protocol?: string;
}
