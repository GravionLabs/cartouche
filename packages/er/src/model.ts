// The model of an entity-relationship diagram; docs/specs/er-diagram-format.md describes its file.
// A logical model: entities, their attributes and the relationships, without indexes and SQL (ADR 0006).

import type {
  Annotation,
  Direction,
  NodeColor,
  Point,
  Spacing,
} from '@gravionlabs/cartouche-format';

export const ER_DIAGRAM_KIND = 'er-diagram';

/** The version of the format that is written (ADR 0002, rule 3). */
export const ER_DIAGRAM_VERSION = 1;

/** How many of an entity take part in a relationship, as crow's foot notation draws the four. */
export const CARDINALITIES = ['one', 'zero-or-one', 'many', 'zero-or-many'] as const;
export type Cardinality = (typeof CARDINALITIES)[number];

export interface ErDiagram {
  readonly kind: typeof ER_DIAGRAM_KIND;
  readonly version: typeof ER_DIAGRAM_VERSION;
  readonly name: string;
  readonly description?: string;
  readonly direction?: Direction;
  readonly spacing?: Spacing;
  readonly entities: readonly Entity[];
  readonly relationships: readonly Relationship[];
  /** Notes and frames; absent rather than empty. */
  readonly annotations?: readonly Annotation[];
}

export interface Entity {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly attributes: readonly Attribute[];
  readonly color?: NodeColor;
  readonly position?: Point;
}

export interface Attribute {
  readonly name: string;
  /** The data type; empty when not said. */
  readonly type: string;
  /** Part of the primary key. Absent rather than `false`, as the flags below. */
  readonly key?: boolean;
  /** Part of a foreign key. */
  readonly foreign?: boolean;
  readonly unique?: boolean;
  /** May be without a value. */
  readonly optional?: boolean;
}

export interface Relationship {
  readonly id: string;
  /** The id of an entity. */
  readonly from: string;
  /** The id of an entity. */
  readonly to: string;
  readonly label?: string;
  /** Drawn as a solid line, without it dashed. Absent rather than `false`. */
  readonly identifying?: boolean;
  readonly cardinality: Cardinalities;
  /**
   * The points the line passes, in the order from `from` to `to`, in the coordinates of the diagram;
   * without the two ends. A relationship of an entity to itself is drawn without them. Absent rather
   * than empty.
   */
  readonly bends?: readonly Point[];
}

/** The mark at each end of the line: how many of the entity at that end. */
export interface Cardinalities {
  readonly from: Cardinality;
  readonly to: Cardinality;
}
