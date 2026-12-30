// The model of a component diagram; docs/specs/component-diagram-format.md describes its file (ADR 0011).

import type {
  Annotated,
  Direction,
  NodeColor,
  Point,
  Spacing,
} from '@gravionlabs/cartouche-format';

export const COMPONENT_DIAGRAM_KIND = 'component-diagram';

/** The version of the format that is written (ADR 0002, rule 3). */
export const COMPONENT_DIAGRAM_VERSION = 1;

/** A part of a system, a package that groups parts, and an interface that parts share. */
export const COMPONENT_ELEMENT_TYPES = ['component', 'package', 'interface'] as const;
export type ComponentElementType = (typeof COMPONENT_ELEMENT_TYPES)[number];

/** `provides` and `requires` lead from a component to an interface. */
export const COMPONENT_RELATION_KINDS = ['provides', 'requires', 'depends-on'] as const;
export type ComponentRelationKind = (typeof COMPONENT_RELATION_KINDS)[number];

export interface ComponentDiagram extends Annotated {
  readonly kind: typeof COMPONENT_DIAGRAM_KIND;
  readonly version: typeof COMPONENT_DIAGRAM_VERSION;
  readonly name: string;
  readonly description?: string;
  readonly direction?: Direction;
  readonly spacing?: Spacing;
  /** Flat, also where elements lie in others. */
  readonly elements: readonly ComponentElement[];
  readonly relations: readonly ComponentRelation[];
}

export interface ComponentElement {
  readonly id: string;
  /** Always set here; the file leaves out `component`. */
  readonly type: ComponentElementType;
  readonly name: string;
  /** Only of a component, without the «». */
  readonly stereotype?: string;
  readonly description?: string;
  readonly color?: NodeColor;
  /** Of the whole diagram, not relative to the parent. An element that others lie in has none. */
  readonly position?: Point;
  /** The id of the package or component this one lies in. */
  readonly parent?: string;
}

export interface ComponentRelation {
  readonly id: string;
  readonly kind: ComponentRelationKind;
  /** The id of an element. */
  readonly from: string;
  /** The id of an element. */
  readonly to: string;
  readonly label?: string;
}
