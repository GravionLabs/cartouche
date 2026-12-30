// The model of a class diagram; docs/specs/class-diagram-format.md describes its file.
// It follows the UML example of f-flow (https://github.com/Foblex/f-flow, apps/example-apps/uml-diagram).

import type {
  Annotated,
  Direction,
  NodeColor,
  Point,
  Size,
  Spacing,
} from '@gravionlabs/cartouche-format';

export const CLASS_DIAGRAM_KIND = 'class-diagram';

/** The version of the format that is written (ADR 0002, rule 3). */
export const CLASS_DIAGRAM_VERSION = 1;

/** Public, private, protected and package, as UML writes them. */
export const VISIBILITIES = ['+', '-', '#', '~'] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export const RELATION_KINDS = [
  'association',
  'dependency',
  'inheritance',
  'aggregation',
  'composition',
  'realization',
] as const;
export type RelationKind = (typeof RELATION_KINDS)[number];

/** The ends of an association that can be navigable: the class at `to`, at `from`, or both. */
export const NAVIGABILITIES = ['to', 'from', 'both'] as const;
export type Navigability = (typeof NAVIGABILITIES)[number];

/** The stereotypes of a class that has values. */
export const ENUMERATION_STEREOTYPES: readonly string[] = ['enumeration', 'enum'];

export interface ClassDiagram extends Annotated {
  readonly kind: typeof CLASS_DIAGRAM_KIND;
  readonly version: typeof CLASS_DIAGRAM_VERSION;
  readonly name: string;
  readonly description?: string;
  readonly direction?: Direction;
  readonly spacing?: Spacing;
  readonly packages: readonly Package[];
  readonly classes: readonly Class[];
  readonly relations: readonly Relation[];
}

export interface Package {
  readonly id: string;
  readonly name: string;
  /** The id of the package this one lies in. */
  readonly parent?: string;
  /** The layer of an architecture the package belongs to, e.g. `domain`. */
  readonly layer?: string;
  readonly description?: string;
  readonly position?: Point;
  readonly size?: Size;
}

export interface Class {
  readonly id: string;
  readonly name: string;
  /** The id of a package. */
  readonly package?: string;
  readonly stereotype?: string;
  /** Absent rather than `false`. */
  readonly abstract?: boolean;
  /** The values of an enumeration; none of them empty. Absent rather than empty. */
  readonly values?: readonly string[];
  readonly attributes: readonly Attribute[];
  readonly methods: readonly Method[];
  readonly notes?: readonly string[];
  readonly color?: NodeColor;
  readonly position?: Point;
}

export interface Attribute {
  readonly visibility: Visibility;
  /** Belongs to the class, not to its objects. Absent rather than `false`. */
  readonly static?: boolean;
  readonly name: string;
  /** Empty when not said. */
  readonly type: string;
}

export interface Method {
  readonly visibility: Visibility;
  /** Belongs to the class, not to its objects. Absent rather than `false`. */
  readonly static?: boolean;
  /** Has no implementation here. Absent rather than `false`. */
  readonly abstract?: boolean;
  readonly name: string;
  /** As written between the parentheses, e.g. `id: string, count: number`; empty for none. */
  readonly params: string;
  /** Empty when not said. */
  readonly returns: string;
}

export interface Relation {
  readonly id: string;
  readonly kind: RelationKind;
  /** The id of a class. */
  readonly from: string;
  /** The id of a class. */
  readonly to: string;
  /** Only an association shows it. Absent when nothing is said about the direction. */
  readonly navigable?: Navigability;
  readonly label?: string;
  readonly multiplicity?: Multiplicity;
  /**
   * The points the line passes, in the order from `from` to `to`, in the coordinates of the diagram;
   * without the two ends. A relation of a class to itself is drawn without them. Absent rather than empty.
   */
  readonly bends?: readonly Point[];
}

export interface Multiplicity {
  readonly from?: string;
  readonly to?: string;
}
