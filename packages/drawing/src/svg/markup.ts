import type { Point, Rect } from '@gravionlabs/cartouche-format';

/** What XML 1.0 cannot hold at all, not even as a reference. */
const NOT_XML = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;

const ENTITIES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

/** A text of a document as the content or an attribute value of an element. */
export const escapeXml = (value: string): string =>
  value.replace(NOT_XML, '\uFFFD').replace(/[&<>"']/g, (c) => ENTITIES[c]!);

/** Rounded to a tenth, so output is stable and compact. */
export const num = (value: number): string => String(Math.round(value * 10) / 10 + 0);

/** A rectangle with round corners; `attributes` is its paint, as written into the element. */
export const rectElement = (
  { x, y, width, height }: Rect,
  radius: number,
  attributes: string,
): string =>
  `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${num(radius)}" ${attributes}/>`;

/** The same rectangle as the `d` of a path, for whoever draws paths only. */
export function rectPath({ x, y, width, height }: Rect, radius: number): string {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  const arc = `A${num(r)} ${num(r)} 0 0 1`;
  return (
    `M${num(x + r)} ${num(y)}H${num(x + width - r)}${arc} ${num(x + width)} ${num(y + r)}` +
    `V${num(y + height - r)}${arc} ${num(x + width - r)} ${num(y + height)}` +
    `H${num(x + r)}${arc} ${num(x)} ${num(y + height - r)}` +
    `V${num(y + r)}${arc} ${num(x + r)} ${num(y)}Z`
  );
}

export interface TextStyle {
  readonly size: number;
  readonly fill: string;
  readonly weight?: number;
  readonly italic?: boolean;
  readonly underline?: boolean;
  readonly anchor?: 'middle' | 'end';
}

/** One line of text, centered on `y`. */
export const textElement = (body: string, x: number, y: number, style: TextStyle): string =>
  `<text x="${num(x)}" y="${num(y)}" font-size="${style.size}"` +
  (style.weight ? ` font-weight="${style.weight}"` : '') +
  (style.italic ? ' font-style="italic"' : '') +
  (style.underline ? ' text-decoration="underline"' : '') +
  (style.anchor ? ` text-anchor="${style.anchor}"` : '') +
  ` dominant-baseline="central" xml:space="preserve" fill="${style.fill}">${escapeXml(body)}</text>`;

/** The lines of a text, one below the other from `top`, each `lineHeight` high. */
export const textLines = (
  body: string,
  x: number,
  top: number,
  lineHeight: number,
  style: TextStyle,
): string =>
  body
    .split('\n')
    .map((row, index) => textElement(row, x, top + (index + 0.5) * lineHeight, style))
    .join('');

/** A polyline with rounded corners; the last segment stays straight so the marker is true. */
export function roundedPath(points: readonly Point[], radius: number): string {
  const [first, ...rest] = points;
  let path = `M${num(first!.x)} ${num(first!.y)}`;
  for (let i = 0; i < rest.length - 1; i++) {
    const before = points[i]!;
    const corner = rest[i]!;
    const after = rest[i + 1]!;
    const r = Math.min(radius, distance(before, corner) / 2, distance(corner, after) / 2);
    const from = toward(corner, before, r);
    const to = toward(corner, after, r);
    path += ` L${num(from.x)} ${num(from.y)} Q${num(corner.x)} ${num(corner.y)} ${num(to.x)} ${num(to.y)}`;
  }
  const last = points[points.length - 1]!;
  return `${path} L${num(last.x)} ${num(last.y)}`;
}

/** The length of a horizontal or vertical segment. */
export const distance = (a: Point, b: Point): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** `by` pixels from a point towards another one that is level with it. */
export function toward(from: Point, to: Point, by: number): Point {
  const length = distance(from, to) || 1;
  return {
    x: from.x + ((to.x - from.x) * by) / length,
    y: from.y + ((to.y - from.y) * by) / length,
  };
}
