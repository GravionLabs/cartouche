// What the drawings of two states in one picture share: the marks, their signs and colors, the legend
// and the words of the text alternative. No mark is told by its color alone: each has a sign, and a
// removed element is also dashed.

import type {
  DiagramDiff,
  ElementChange,
  Point,
  Rect,
  SvgOptions,
} from '@gravionlabs/cartouche-format';
import { escapeXml, num, textElement } from './svg/markup';
import { lightDarkOf } from './svg/light-dark';
import type { SvgTheme } from './svg/theme';
import { textSize } from './text';

export type Mark = ElementChange['change'];

export const MARKS: readonly Mark[] = ['added', 'removed', 'changed'];

type MarkColors = Readonly<Record<Mark, string>>;

const LIGHT_MARKS: MarkColors = { added: '#1a7f37', removed: '#c62828', changed: '#9a6700' };
const DARK_MARKS: MarkColors = { added: '#56c271', removed: '#f07470', changed: '#e0a93c' };

/** Green, red and amber, each readable on the background of its theme. */
export const MARK_COLORS: Readonly<Record<NonNullable<SvgOptions['theme']>, MarkColors>> = {
  light: LIGHT_MARKS,
  dark: DARK_MARKS,
  auto: lightDarkOf(LIGHT_MARKS, DARK_MARKS),
};

/** What a drawing needs to know of a diagram that holds two states. */
export interface Comparison<T> {
  /** By the object in the drawn diagram; what has none is muted. */
  readonly marks: ReadonlyMap<object, Mark>;
  /** The new state, which the text alternative describes. */
  readonly now: T;
  /** The changes in words, for the text alternative. */
  readonly summary: string;
}

export interface Paint {
  readonly marks: ReadonlyMap<object, Mark>;
  readonly colors: Readonly<Record<Mark, string>>;
}

/** A piece of a drawing and the room it takes, so that nothing is cut off. */
export interface Drawn {
  readonly svg: string;
  readonly box: Rect;
}

/** The radius of a sign. */
export const BADGE = 6;
export const REMOVED_DASH = '3 3';
/** The opacity of the lines of what did not change. */
export const FADED = 0.5;

const SIGNS: Readonly<Record<Mark, string>> = {
  added: 'M-3 0H3M0 -3V3',
  removed: 'M-3 0H3',
  changed: 'M-3.5 1Q-1.75 -2.5 0 0T3.5 -1',
};

/** The sign of a mark around a point: plus, minus or a wave in a disc of its color. */
export const badge = (
  mark: Mark,
  x: number,
  y: number,
  colors: Paint['colors'],
  theme: SvgTheme,
): string =>
  `<g class="sign-${mark}" transform="translate(${num(x)} ${num(y)})">` +
  `<circle r="${BADGE}" fill="${colors[mark]}"/>` +
  `<path d="${SIGNS[mark]}" fill="none" stroke="${theme.background}" stroke-width="1.5"/></g>`;

/** A border in the color of the mark, with a light tint of it; dashed for what was removed. */
export const outline = (
  mark: Mark,
  { x, y, width, height }: Rect,
  radius: number,
  colors: Paint['colors'],
  tinted = true,
): string =>
  `<rect class="mark-${escapeXml(mark)}" x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${radius}"` +
  (tinted ? ` fill="${colors[mark]}" fill-opacity="0.08"` : ' fill="none"') +
  ` stroke="${colors[mark]}" stroke-width="2"${mark === 'removed' ? ` stroke-dasharray="${REMOVED_DASH}"` : ''}/>`;

/** Each sign with its word, below what `view` holds. */
export function legend(view: Rect, theme: SvgTheme, colors: Paint['colors']): Drawn {
  const y = view.y + view.height + 24;
  let x = view.x + BADGE;
  const parts = MARKS.map((mark) => {
    const svg =
      badge(mark, x, y, colors, theme) +
      textElement(mark, x + 2 * BADGE, y, { size: 11, fill: theme.text });
    x += 3 * BADGE + textSize(mark).width + 16;
    return svg;
  });
  return {
    svg: `<g class="legend">${parts.join('')}</g>`,
    box: { x: view.x, y: y - BADGE, width: x - BADGE - 16 - view.x, height: 2 * BADGE },
  };
}

/** The point half way along a line of right angles. */
export function middle(points: readonly Point[]): Point {
  const lengths = points
    .slice(1)
    .map((to, i) => Math.abs(to.x - points[i]!.x) + Math.abs(to.y - points[i]!.y));
  let left = lengths.reduce((sum, length) => sum + length, 0) / 2;
  for (const [i, length] of lengths.entries()) {
    if (left <= length && length > 0) {
      const from = points[i]!;
      const to = points[i + 1]!;
      const share = left / length;
      return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
    }
    left -= length;
  }
  return points[0]!;
}

/** `2 changes: added class "Invoice"; changed attribute "Order.total".` */
export function changeSummary({ changes, positionsChanged }: DiagramDiff): string {
  const parts: string[] = [];
  if (changes.length > 0) {
    const list = changes.map(({ change, element, name }) => `${change} ${element} "${name}"`);
    parts.push(`${changes.length} change${changes.length === 1 ? '' : 's'}: ${list.join('; ')}.`);
  }
  if (positionsChanged > 0) {
    parts.push(`${positionsChanged} position${positionsChanged === 1 ? '' : 's'} changed.`);
  }
  return parts.join(' ');
}
