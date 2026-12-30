// The model of a C4 diagram of the levels context and container; docs/specs/c4-diagram-format.md describes its file
// (ADR 0017). There is no field for the level: a diagram with containers is one of the container level.

import type {
  Annotated,
  Direction,
  NodeColor,
  Point,
  Spacing,
} from '@gravionlabs/cartouche-format';

export const C4_DIAGRAM_KIND = 'c4-diagram';

/** The version of the format that is written (ADR 0002, rule 3). */
export const C4_DIAGRAM_VERSION = 1;

/** Someone who uses a system, a software system, a part of one that runs on its own, and a frame around others. */
export const C4_ELEMENT_TYPES = ['person', 'system', 'container', 'boundary'] as const;
export type C4ElementType = (typeof C4_ELEMENT_TYPES)[number];

/** How a container is drawn. */
export const C4_SHAPES = ['application', 'database', 'queue'] as const;
export type C4Shape = (typeof C4_SHAPES)[number];

export interface C4Diagram extends Annotated {
  readonly kind: typeof C4_DIAGRAM_KIND;
  readonly version: typeof C4_DIAGRAM_VERSION;
  readonly name: string;
  readonly description?: string;
  readonly direction?: Direction;
  readonly spacing?: Spacing;
  /** Flat, also where elements lie in others. */
  readonly elements: readonly C4Element[];
  readonly relations: readonly C4Relation[];
}

export interface C4Element {
  readonly id: string;
  /** Always set here; the file leaves out `system`. */
  readonly type: C4ElementType;
  readonly name: string;
  readonly description?: string;
  readonly color?: NodeColor;
  /** Of the whole diagram, not relative to the parent. A boundary that others lie in has none. */
  readonly position?: Point;
  /** The id of the element this one lies in. */
  readonly parent?: string;
  /** Outside of what is described. Absent rather than `false`. */
  readonly external?: boolean;
  /** Only of a container. */
  readonly technology?: string;
  /** Only of a container. Absent rather than `application`. */
  readonly shape?: Exclude<C4Shape, 'application'>;
}

export interface C4Relation {
  readonly id: string;
  /** The id of an element. */
  readonly from: string;
  /** The id of an element. */
  readonly to: string;
  readonly text?: string;
  readonly technology?: string;
}
