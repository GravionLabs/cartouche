// The arrows of a PlantUML class diagram: from the text of an arrow to the kind of the relation, its
// order and its navigable ends.

import type { Navigability, RelationKind } from './model';

export interface Arrow {
  readonly kind: RelationKind;
  /** The relation goes from the right class to the left one. */
  readonly reversed?: boolean;
  readonly navigable?: Navigability;
  /** The end that is a lollipop, `()`; such an arrow is no relation. */
  readonly lollipop?: 'left' | 'right';
  /** `[hidden]`: PlantUML draws nothing. */
  readonly hidden?: boolean;
  /** It has a color or a style that is left out. */
  readonly styled?: boolean;
  /** An end that is read as no end at all: `+`, `#`, `x` or `}`. */
  readonly plain?: boolean;
  /** A dashed line that is read as something it does not say: without a head, or with a diamond. */
  readonly dashed?: boolean;
  /** One of two heads is left out. */
  readonly twoWay?: boolean;
}

/** A head, a line of any length that a style or a direction may stand in, and a tail. */
const ARROW =
  /(<\||<|\^|\(\)|\*|\+|#|[ox}](?=[-.]))?(-+|\.+)(?:(?=[[a-z])(\[[^[\]]*\])?(?:left|lef|le|l|right|righ|rig|ri|r|up|u|down|dow|do|d)?(\[[^[\]]*\])?(-+|\.+))?(\|>|>|\^|\(\)|\*|\+|#|[ox}](?![\p{L}\p{M}\p{N}_]))?/uy;

const TRIANGLES = new Set(['<|', '|>', '^']);
const PLAIN = new Set(['+', '#', 'x', '}']);

/** The arrow at `at` and where it ends; nothing when none is there. */
export function readArrow(text: string, at: number): { arrow: Arrow; end: number } | undefined {
  ARROW.lastIndex = at;
  const found = ARROW.exec(text);
  if (!found) return undefined;
  const [, head = '', line = '', first = '', second = '', rest, tail = ''] = found;
  // Both halves of a line are solid, or both are dashed.
  if (rest && rest[0] !== line[0]) return undefined;
  const styles = `${first}${second}`.split(/[[\],;]+/).filter(Boolean);
  const dashes = (style: string) => style === 'dashed' || style === 'dotted';
  const marks = {
    ...(styles.includes('hidden') && { hidden: true }),
    ...(styles.some((style) => style !== 'hidden' && !dashes(style)) && { styled: true }),
  };
  const dashed = line[0] === '.' || styles.some(dashes);
  return { arrow: { ...meaning(head, dashed, tail), ...marks }, end: ARROW.lastIndex };
}

function meaning(head: string, dashed: boolean, tail: string): Arrow {
  if (head === '()' || tail === '()') {
    return { kind: 'association', lollipop: head === '()' ? 'left' : 'right' };
  }
  const twoWay = head && tail ? { twoWay: true } : {};
  // A triangle points at `to`, a diamond sits at `from`.
  if (TRIANGLES.has(head) || TRIANGLES.has(tail)) {
    const kind = dashed ? 'realization' : 'inheritance';
    return { kind, reversed: TRIANGLES.has(head), ...twoWay };
  }
  for (const [mark, kind] of [
    ['*', 'composition'],
    ['o', 'aggregation'],
  ] as const) {
    if (head !== mark && tail !== mark) continue;
    return { kind, reversed: head !== mark, ...(dashed && { dashed: true }), ...twoWay };
  }
  if (PLAIN.has(head) || PLAIN.has(tail)) return { kind: 'association', plain: true };
  if (dashed) {
    if (!head && !tail) return { kind: 'dependency', dashed: true };
    return { kind: 'dependency', reversed: !tail, ...twoWay };
  }
  const navigable = head && tail ? 'both' : tail ? 'to' : head ? 'from' : undefined;
  return { kind: 'association', ...(navigable && { navigable }) };
}
