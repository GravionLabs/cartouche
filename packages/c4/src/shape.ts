// What the outline of a look is made of, for whoever draws it: the SVG and the canvas of the editor.

import { num } from '@gravionlabs/cartouche-drawing';
import type { Rect } from '@gravionlabs/cartouche-format';
import { C4_CARD, type C4Look } from './size';

/** How far inside its outline the second one of an external element runs. */
const SECOND = 4;

/**
 * `body` is the outline that is filled, dashed for a boundary; `second` the outline of an external
 * element inside it; `line` another line of the shape; `dot` is filled in the color of the lines.
 */
export type C4ShapePart = { readonly role: 'body' | 'second' | 'line' | 'dot' } & (
  | { readonly type: 'path'; readonly d: string }
  | (Rect & { readonly type: 'rect'; readonly radius: number })
  | { readonly type: 'circle'; readonly cx: number; readonly cy: number; readonly r: number }
);

type Geometry = C4ShapePart extends infer P ? (P extends P ? Omit<P, 'role'> : never) : never;

/** The outline of a look in a box; the measures shrink with a small box. */
function outline(look: C4Look, box: Rect): Geometry {
  const { x, y, width, height } = box;
  const right = x + width;
  const bottom = y + height;
  if (look === 'database') {
    const lid = Math.min(C4_CARD.lid, height / 5);
    const half = num(width / 2);
    return {
      type: 'path',
      d: `M${num(x)} ${num(y + lid)}A${half} ${num(lid)} 0 0 1 ${num(right)} ${num(y + lid)}V${num(bottom - lid)}A${half} ${num(lid)} 0 0 1 ${num(x)} ${num(bottom - lid)}Z`,
    };
  }
  if (look === 'queue') {
    const cap = Math.min(C4_CARD.cap, width / 5);
    const half = num(height / 2);
    return {
      type: 'path',
      d: `M${num(x + cap)} ${num(y)}H${num(right - cap)}A${num(cap)} ${half} 0 0 1 ${num(right - cap)} ${num(bottom)}H${num(x + cap)}A${num(cap)} ${half} 0 0 1 ${num(x + cap)} ${num(y)}Z`,
    };
  }
  const radius =
    look === 'person' ? Math.min(C4_CARD.round, height / 3) : look === 'boundary' ? 8 : 4;
  return { type: 'rect', x, y, width, height, radius };
}

/** The outline with what else tells a look apart, and a second outline for an external element. */
export function c4Shape(look: C4Look, box: Rect, external: boolean): readonly C4ShapePart[] {
  const { x, y, width, height } = box;
  const parts: C4ShapePart[] = [{ role: 'body', ...outline(look, box) }];
  if (external) {
    const by = Math.min(SECOND, height / 6);
    const inner = { x: x + by, y: y + by, width: width - 2 * by, height: height - 2 * by };
    parts.push({ role: 'second', ...outline(look, inner) });
  }
  const line = (d: string) => parts.push({ role: 'line', type: 'path', d });
  if (look === 'database') {
    const lid = Math.min(C4_CARD.lid, height / 5);
    line(
      `M${num(x)} ${num(y + lid)}A${num(width / 2)} ${num(lid)} 0 0 0 ${num(x + width)} ${num(y + lid)}`,
    );
  }
  if (look === 'queue') {
    const cap = Math.min(C4_CARD.cap, width / 5);
    line(
      `M${num(x + width - cap)} ${num(y)}A${num(cap)} ${num(height / 2)} 0 0 0 ${num(x + width - cap)} ${num(y + height)}`,
    );
  }
  if (look === 'application') {
    const bar = Math.min(C4_CARD.bar, height / 3);
    line(`M${num(x)} ${num(y + bar)}H${num(x + width)}`);
    for (const dot of [1, 2, 3]) {
      const cx = x + (dot * bar * 2) / 3;
      parts.push({ role: 'dot', type: 'circle', cx, cy: y + bar / 2, r: bar / 7 });
    }
  }
  if (look === 'person') {
    const scale = Math.min(1, height / 48);
    const middle = x + width / 2;
    const reach = 11 * scale;
    parts.push({ role: 'line', type: 'circle', cx: middle, cy: y + 13 * scale, r: 6 * scale });
    line(
      `M${num(middle - reach)} ${num(y + 32 * scale)}A${num(reach)} ${num(reach)} 0 0 1 ${num(middle + reach)} ${num(y + 32 * scale)}Z`,
    );
  }
  return parts;
}

/** A part as the `d` of a path, for whoever draws paths only. */
export function c4PartPath(part: C4ShapePart): string {
  if (part.type === 'path') return part.d;
  if (part.type === 'circle') {
    const { cx, cy, r } = part;
    const arc = `A${num(r)} ${num(r)} 0 1 0`;
    return `M${num(cx - r)} ${num(cy)}${arc} ${num(cx + r)} ${num(cy)}${arc} ${num(cx - r)} ${num(cy)}Z`;
  }
  const { x, y, width, height, radius } = part;
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  const arc = `A${num(r)} ${num(r)} 0 0 1`;
  return (
    `M${num(x + r)} ${num(y)}H${num(x + width - r)}${arc} ${num(x + width)} ${num(y + r)}` +
    `V${num(y + height - r)}${arc} ${num(x + width - r)} ${num(y + height)}` +
    `H${num(x + r)}${arc} ${num(x)} ${num(y + height - r)}` +
    `V${num(y + r)}${arc} ${num(x + r)} ${num(y)}Z`
  );
}
