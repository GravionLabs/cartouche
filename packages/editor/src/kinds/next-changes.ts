// What a line let go on the empty canvas adds in the kinds whose elements lie in others: an element
// of a type that the source may be related to, with the relation. The rules of each kind decide.
import type { Point } from '@gravionlabs/cartouche-format';
import type { CanvasLink, CanvasOpenLine } from '../canvas/canvas-model';
import {
  addedAt,
  addedUnder,
  holdersOf,
  type NestedElement,
  type NestedKind,
  type NextOffer,
  nextOfferOf,
} from './nested-changes';

/** The ends of a relation and the kinds that fit them; `asks` where one is to be chosen. */
export interface NextEnds<E, K> {
  readonly from: E;
  readonly to: E;
  readonly kinds: readonly K[];
  readonly asks: boolean;
}

/** What a kind tells about the elements that may follow another one. */
export interface NextRules<D, E extends NestedElement, T extends string, K> {
  readonly nesting: NestedKind<D, E>;
  /** The types that can be added at all, without those that are there to hold others. */
  readonly types: readonly T[];
  readonly typeOf: (element: E) => string;
  readonly add: (diagram: D, type: T) => { diagram: D; id?: string };
  /** What a line between two elements becomes. */
  readonly ends: (
    diagram: D,
    link: CanvasLink,
  ) => NextEnds<E, K> | { readonly refused: string } | undefined;
  readonly relate: (
    diagram: D,
    relation: { from: string; to: string; kind: K },
  ) => { diagram: D; id?: string };
  /** Whether a line let go on the element ends at a group; without it, one that others lie in. */
  readonly isGroup?: (element: E) => boolean;
  /** Why nothing may be related to the element at all, where no type is left. */
  readonly refusal?: (source: E) => string | undefined;
  /** The type that is chosen already; without it, that of the source. */
  readonly usual?: T;
  /**
   * A line let go on a group adds the element inside it, as on the empty canvas; without it, such a
   * line adds nothing, and the element is put outside of all others.
   */
  readonly intoGroup?: boolean;
}

/** The relation a new element of this type would have; nothing where none is allowed. */
export function nextEndsOf<D, E extends NestedElement, T extends string, K>(
  rules: NextRules<D, E, T, K>,
  diagram: D,
  sourceId: string,
  type: T,
): NextEnds<E, K> | undefined {
  const { diagram: added, id } = rules.add(diagram, type);
  if (id === undefined) return undefined;
  const ends = rules.ends(added, { sourceId, targetId: id });
  if (!ends || 'refused' in ends) return undefined;
  const { from, to } = ends;
  const kinds = ends.kinds.filter(
    (kind) => rules.relate(added, { from: from.id, to: to.id, kind }).id !== undefined,
  );
  return kinds.length > 0 ? { ...ends, kinds } : undefined;
}

/**
 * Whether a line let go there adds anything, see {@link nextOfferOf}, and the types it can add, the
 * usual one, else that of the source, first where it is among them.
 */
export function nextTypesOf<D, E extends NestedElement, T extends string, K>(
  rules: NextRules<D, E, T, K>,
  diagram: D,
  line: Pick<CanvasOpenLine, 'sourceId' | 'at'>,
): NextOffer & { readonly types: readonly T[] } {
  const elements = rules.nesting.elements(diagram);
  const holders = holdersOf(elements);
  const source = elements.find((e) => e.id === line.sourceId);
  const isGroup = rules.intoGroup
    ? () => false
    : (rules.isGroup ?? (({ id }: E) => holders.has(id)));
  const offer = nextOfferOf(rules.nesting, diagram, line, isGroup);
  if (!offer.menu || !source) return { menu: false, types: [] };
  const own = rules.usual ?? rules.typeOf(source);
  const types = rules.types
    .filter((type) => nextEndsOf(rules, diagram, line.sourceId, type) !== undefined)
    .sort((a, b) => Number(b === own) - Number(a === own));
  if (types.length > 0) return { menu: true, types };
  return { menu: false, reason: rules.refusal?.(source), types };
}

/** The element to add where a line was let go, with the kind of its relation. */
export interface NextAt<T, K> {
  /** Where the line begins. */
  readonly sourceId: string;
  readonly type: T;
  readonly kind: K;
  /** Where the pointer let go: the middle of the element. */
  readonly at: Point;
  /** The gap of the grid the element goes on; unset without snapping. */
  readonly gap?: number;
}

/**
 * A new element where a line was let go, with the relation; see {@link addedAt}, and
 * {@link addedUnder} for the kinds that add into a group.
 */
export function addedNext<D, E extends NestedElement, T extends string, K>(
  rules: NextRules<D, E, T, K>,
  diagram: D,
  next: NextAt<T, K>,
): { diagram: D; id?: string; relationId?: string } {
  if (!nextTypesOf(rules, diagram, next).types.includes(next.type)) return { diagram };
  let relationId: string | undefined;
  const place = rules.intoGroup ? addedUnder : addedAt;
  const result = place(rules.nesting, diagram, next, (pinned) => {
    const ends = nextEndsOf(rules, pinned, next.sourceId, next.type);
    if (!ends?.kinds.includes(next.kind)) return { diagram: pinned };
    // The same element as the one the ends were found with.
    const { diagram: added, id } = rules.add(pinned, next.type);
    const related = rules.relate(added, {
      from: ends.from.id,
      to: ends.to.id,
      kind: next.kind,
    });
    relationId = related.id;
    return related.id === undefined ? { diagram: pinned } : { diagram: related.diagram, id };
  });
  return result.id === undefined ? result : { ...result, relationId };
}
