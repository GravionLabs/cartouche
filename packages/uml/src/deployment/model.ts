// The model of a deployment diagram; docs/specs/deployment-diagram-format.md describes its file (ADR 0015).

import type {
  Annotated,
  Direction,
  NodeColor,
  Point,
  Spacing,
} from '@gravionlabs/cartouche-format';

export const DEPLOYMENT_DIAGRAM_KIND = 'deployment-diagram';

/** The version of the format that is written (ADR 0002, rule 3). */
export const DEPLOYMENT_DIAGRAM_VERSION = 1;

/** A place where something runs, and what is deployed onto it. */
export const DEPLOYMENT_ELEMENT_TYPES = ['node', 'artifact'] as const;
export type DeploymentElementType = (typeof DEPLOYMENT_ELEMENT_TYPES)[number];

/** A `communication-path` connects nodes, `depends-on` artifacts. */
export const DEPLOYMENT_RELATION_KINDS = ['communication-path', 'depends-on'] as const;
export type DeploymentRelationKind = (typeof DEPLOYMENT_RELATION_KINDS)[number];

export interface DeploymentDiagram extends Annotated {
  readonly kind: typeof DEPLOYMENT_DIAGRAM_KIND;
  readonly version: typeof DEPLOYMENT_DIAGRAM_VERSION;
  readonly name: string;
  readonly description?: string;
  readonly direction?: Direction;
  readonly spacing?: Spacing;
  /** Flat, also where elements lie in others. */
  readonly elements: readonly DeploymentElement[];
  readonly relations: readonly DeploymentRelation[];
}

export interface DeploymentElement {
  readonly id: string;
  /** Always set here; the file leaves out `node`. */
  readonly type: DeploymentElementType;
  readonly name: string;
  /** Only of a node, without the «». */
  readonly stereotype?: string;
  readonly description?: string;
  readonly color?: NodeColor;
  /** Of the whole diagram, not relative to the parent. An element that others lie in has none. */
  readonly position?: Point;
  /** The id of the node this one lies in. */
  readonly parent?: string;
}

export interface DeploymentRelation {
  readonly id: string;
  readonly kind: DeploymentRelationKind;
  /** The id of an element. */
  readonly from: string;
  /** The id of an element. */
  readonly to: string;
  readonly label?: string;
}
