// The model of a use case diagram; docs/specs/use-case-diagram-format.md describes its file (ADR 0012).

import type {
  Annotated,
  Direction,
  NodeColor,
  Point,
  Spacing,
} from '@gravionlabs/cartouche-format';

export const USE_CASE_DIAGRAM_KIND = 'use-case-diagram';

/** The version of the format that is written (ADR 0002, rule 3). */
export const USE_CASE_DIAGRAM_VERSION = 1;

/** What a user does with a system, who does it, and the system itself. */
export const USE_CASE_ELEMENT_TYPES = ['use-case', 'actor', 'system'] as const;
export type UseCaseElementType = (typeof USE_CASE_ELEMENT_TYPES)[number];

/**
 * `include` leads from the use case that includes to the included one, `extend` from the extending
 * use case to the extended one, `generalization` from the special to the general element.
 */
export const USE_CASE_RELATION_KINDS = [
  'association',
  'include',
  'extend',
  'generalization',
] as const;
export type UseCaseRelationKind = (typeof USE_CASE_RELATION_KINDS)[number];

export interface UseCaseDiagram extends Annotated {
  readonly kind: typeof USE_CASE_DIAGRAM_KIND;
  readonly version: typeof USE_CASE_DIAGRAM_VERSION;
  readonly name: string;
  readonly description?: string;
  readonly direction?: Direction;
  readonly spacing?: Spacing;
  /** Flat, also where use cases lie in systems. */
  readonly elements: readonly UseCaseElement[];
  readonly relations: readonly UseCaseRelation[];
}

export interface UseCaseElement {
  readonly id: string;
  /** Always set here; the file leaves out `use-case`. */
  readonly type: UseCaseElementType;
  readonly name: string;
  /** Only of an actor, without the «». */
  readonly stereotype?: string;
  readonly description?: string;
  readonly color?: NodeColor;
  /** Of the whole diagram, not relative to the parent. A system that use cases lie in has none. */
  readonly position?: Point;
  /** The id of the system a use case lies in. */
  readonly parent?: string;
}

export interface UseCaseRelation {
  readonly id: string;
  readonly kind: UseCaseRelationKind;
  /** The id of an element. */
  readonly from: string;
  /** The id of an element. */
  readonly to: string;
  readonly label?: string;
}
