// The arrows of PlantUML's sequence diagrams: which way a message goes, what kind of message is
// nearest, and what of the arrow Cartouche has no place for.

import type { Cursor } from '@gravionlabs/cartouche-drawing/mermaid-source';
import type { MessageKind } from './model';

export type ArrowNote = 'styles' | 'circles' | 'crosses' | 'twoWay' | 'halves';

export interface PlantUmlArrow {
  readonly kind: MessageKind;
  /** The sender is written to the right of the arrow. */
  readonly reversed: boolean;
  /** The message is lost: its arrow has a cross. */
  readonly crossed: boolean;
  readonly notes: readonly ArrowNote[];
}

/**
 * A circle or cross at the right end. Without an end of the message after it, the `x` or `o` is the
 * name of the participant itself, as in `A->x: text`.
 */
const MARK = String.raw`[ox](?=[ \t]*["\]?{]|[ \t]+[\p{L}\p{M}\p{N}_.])`;

/**
 * The end at the left, the line with its style, and the end at the right. Sticky, and it cannot
 * backtrack far: a `[` separates the two runs of dashes.
 */
const ARROW = new RegExp(
  String.raw`((?:[ox]|\(\d+\))?<<?_?|[ox]?\/\/?|[ox]?\\\\?|[ox])?` +
    String.raw`(-*)(?:\[([^[\]]*)\](-*))?` +
    String.raw`(_?>>?(?:${MARK}|\(\d+\))?|\/\/?(?:${MARK})?|\\\\?(?:${MARK})?|${MARK})?`,
  'uy',
);

/** The arrow at the cursor, which is moved past it; nothing when there is none. */
export function readPlantUmlArrow(cursor: Cursor): PlantUmlArrow | undefined {
  const at = cursor.at;
  const [, left = '', body = '', style, more = '', right = ''] = cursor.match(ARROW) ?? [];
  const leftHead = /[<\\/]/.test(left);
  const rightHead = /[>\\/]/.test(right);
  const [leftCross, rightCross] = [left.includes('x'), right.includes('x')];
  const forward = rightHead || (leftCross && rightCross) || (!leftHead && rightCross);
  if (body.length + more.length === 0 || (!forward && !leftHead)) {
    cursor.at = at;
    return undefined;
  }
  const reversed = !forward;
  const styles = style?.toLowerCase().split(',') ?? [];
  const dotted =
    body.length + more.length > 1 || styles.some((s) => s === 'dashed' || s === 'dotted');
  const crossed = leftCross || rightCross;
  // Two brackets or strokes make the head of the receiver an open one.
  const open = /<<|>>|\/\/|\\\\/.test(reversed ? left : right);
  const ends = left + right;
  const notes: ArrowNote[] = [];
  if (style !== undefined || /[(_]/.test(ends)) notes.push('styles');
  if (ends.includes('o')) notes.push('circles');
  if (crossed) notes.push('crosses');
  if (leftHead && rightHead) notes.push('twoWay');
  if (/[\\/]/.test(ends)) notes.push('halves');
  return {
    kind: dotted ? 'reply' : crossed || open ? 'async' : 'sync',
    reversed,
    crossed,
    notes,
  };
}
