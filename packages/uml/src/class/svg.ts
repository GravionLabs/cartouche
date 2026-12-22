import type { Point, Rect, SvgOptions } from '@gravionlabs/cartouche-format';
import {
  distance,
  escapeXml,
  num,
  roundedPath,
  textElement,
  type TextStyle,
  toward,
} from '../svg/markup';
import { orthogonal } from '../svg/orthogonal';
import { accentColor, FONT, type SvgTheme, THEMES } from '../svg/theme';
import { layoutClassDiagram } from './layout';
import { classMarkerDefs, CLASS_RELATION_STYLES } from './markers';
import type { Class, ClassDiagram, Package, Relation } from './model';
import { CARD, classCompartments, textSize } from './size';

const MARGIN = 24;
const RADIUS = 6;
const CORNER = 8;
const ACCENT = 3;
/** How far apart the middle pieces of relations between the same two classes run. */
const PARALLEL_GAP = 16;

/** A piece of the drawing and the room it takes, so that nothing is cut off. */
interface Drawn {
  readonly svg: string;
  readonly box: Rect;
}

/**
 * The diagram as a standalone SVG, from `layoutClassDiagram`. The same diagram and options give the
 * same text. A relation to a class that does not exist is left out.
 */
export function renderClassDiagramSvg(diagram: ClassDiagram, options: SvgOptions = {}): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutClassDiagram(diagram);
  const rect = (id: string) => layout.elements.get(id)!;

  const cards = diagram.classes.map((c) => rect(c.id));
  const pairOf = ({ from, to }: Relation) => JSON.stringify([from, to].sort());
  const relations = diagram.relations.filter(({ id }) => layout.routes.has(id));
  const pairs = new Map<string, Relation[]>();
  for (const relation of relations) {
    const key = pairOf(relation);
    pairs.set(key, [...(pairs.get(key) ?? []), relation]);
  }

  const lines: Drawn[] = [];
  const labels: Drawn[] = [];
  for (const relation of relations) {
    const route = layout.routes.get(relation.id)!;
    const pair = pairs.get(pairOf(relation))!;
    // The loop of a class to itself already runs at right angles.
    const points =
      relation.from === relation.to
        ? route
        : orthogonal(
            route[0]!,
            route[route.length - 1]!,
            rect(relation.from),
            rect(relation.to),
            cards,
            (pair.indexOf(relation) - (pair.length - 1) / 2) * PARALLEL_GAP,
          );
    lines.push(relationLine(relation, points, theme, prefix));
    labels.push(...relationTexts(relation, points, theme));
  }

  const drawn = [
    ...diagram.packages.map((p) => packageBox(p, rect(p.id), theme)),
    ...lines,
    ...diagram.classes.map((c) => classCard(c, rect(c.id), theme)),
    ...labels,
  ];
  const view = viewOf(drawn.map(({ box }) => box));

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(view.width)}" height="${num(view.height)}" viewBox="${num(view.x)} ${num(view.y)} ${num(view.width)} ${num(view.height)}" font-family="${escapeXml(FONT)}" role="img">`,
    `<title>${escapeXml(diagram.name)}</title>`,
    '<defs>',
    classMarkerDefs(prefix, { line: theme.muted, hollow: theme.card }),
    '</defs>',
    `<rect x="${num(view.x)}" y="${num(view.y)}" width="${num(view.width)}" height="${num(view.height)}" fill="${theme.background}"/>`,
    ...drawn.map(({ svg }) => svg),
    '</svg>',
    '',
  ].join('\n');
}

function viewOf(boxes: readonly Rect[]): Rect {
  if (boxes.length === 0) return { x: 0, y: 0, width: 2 * MARGIN, height: 2 * MARGIN };
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y, width, height } of boxes) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + width);
    bottom = Math.max(bottom, y + height);
  }
  return {
    x: left - MARGIN,
    y: top - MARGIN,
    width: right - left + 2 * MARGIN,
    height: bottom - top + 2 * MARGIN,
  };
}

/** The text cut to a width, as `text-overflow: ellipsis` does. */
function cut(value: string, width: number): string {
  const line = value.replace(/\s+/g, ' ');
  if (textSize(line).width <= width) return line;
  const characters = Array.from(line);
  const fitting = Math.max(0, Math.floor(width / textSize('x').width) - 1);
  return `${characters.slice(0, fitting).join('').trimEnd()}…`;
}

function packageBox(p: Package, box: Rect, theme: SvgTheme): Drawn {
  const { x, y, width, height } = box;
  const room = width - 2 * CARD.paddingX;
  const name = cut(p.name, room);
  const rest = room - textSize(name).width - CARD.paddingX;
  // A layer that only repeats the name says nothing.
  const told = p.layer && p.layer.toLowerCase() !== p.name.toLowerCase() ? p.layer : '';
  const layer = told && rest >= textSize('xxxx').width ? cut(told, rest) : '';
  const parts = [
    `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${RADIUS}" fill="${theme.muted}" fill-opacity="0.06" stroke="${theme.border}"/>`,
    textElement(name, x + CARD.paddingX, y + 16, { size: 13, weight: 600, fill: theme.text }),
  ];
  if (layer) {
    parts.push(
      textElement(layer, x + width - CARD.paddingX, y + 16, {
        size: 11,
        fill: theme.muted,
        anchor: 'end',
      }),
    );
  }
  return { svg: `<g>${parts.join('')}</g>`, box };
}

/** A card like those of Ariadne: an accent bar, the head, then the parts with lines between. */
function classCard(c: Class, box: Rect, theme: SvgTheme): Drawn {
  const { x, y, width, height } = box;
  const right = x + width;
  const parts = [
    `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${RADIUS}" fill="${theme.card}" stroke="${theme.border}"/>`,
    // Along the top edge, following the rounded corners.
    `<path d="M${num(x)} ${num(y + RADIUS)}Q${num(x)} ${num(y)} ${num(x + RADIUS)} ${num(y)}H${num(right - RADIUS)}Q${num(right)} ${num(y)} ${num(right)} ${num(y + RADIUS)}V${num(y + ACCENT)}H${num(x)}Z" fill="${accentColor(c.color, theme)}"/>`,
  ];

  let top = y;
  for (const { part, texts } of classCompartments(c)) {
    if (part !== 'head') {
      parts.push(`<path d="M${num(x)} ${num(top)}H${num(right)}" stroke="${theme.border}"/>`);
    }
    let line = top + CARD.paddingY;
    texts.forEach((value, index) => {
      const isName = part === 'head' && index === texts.length - 1;
      const style: TextStyle = isName
        ? { size: 13, weight: 700, italic: c.abstract, fill: theme.text }
        : part === 'head'
          ? { size: 11, fill: theme.muted }
          : { size: 12, fill: part === 'notes' ? theme.muted : theme.text };
      for (const row of value.split('\n')) {
        parts.push(textElement(row, x + CARD.paddingX, line + CARD.line / 2, style));
        line += CARD.line;
      }
    });
    top = line + CARD.paddingY;
  }
  return { svg: `<g>${parts.join('')}</g>`, box };
}

function relationLine(
  { kind }: Relation,
  points: readonly Point[],
  theme: SvgTheme,
  prefix: string,
): Drawn {
  const { start, end, dashed } = CLASS_RELATION_STYLES[kind];
  const marker = (place: 'start' | 'end', name: string | undefined) =>
    name ? ` marker-${place}="url(#${escapeXml(prefix)}uml-${name})"` : '';
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return {
    svg:
      `<path d="${roundedPath(points, CORNER)}" fill="none" stroke="${theme.muted}" stroke-width="1.5"` +
      `${dashed ? ' stroke-dasharray="6 4"' : ''}${marker('start', start)}${marker('end', end)}/>`,
    box: {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    },
  };
}

/** The label in the middle of the line and the multiplicities beside its ends. */
function relationTexts(
  { label, multiplicity }: Relation,
  points: readonly Point[],
  theme: SvgTheme,
): Drawn[] {
  const texts: Drawn[] = [];
  if (label) {
    const { width, height } = textSize(label);
    const middle = middleOf(points);
    const box = { x: middle.x - width / 2, y: middle.y - height / 2, width, height };
    const rows = label.split('\n').map((row, index) =>
      textElement(row, middle.x, box.y + (index + 0.5) * CARD.line, {
        size: 12,
        fill: theme.text,
        anchor: 'middle',
      }),
    );
    texts.push({
      svg: `<g><rect x="${num(box.x)}" y="${num(box.y)}" width="${num(width)}" height="${num(height)}" rx="4" fill="${theme.background}"/>${rows.join('')}</g>`,
      box,
    });
  }
  const last = points.length - 1;
  if (multiplicity?.from) {
    texts.push(besideEnd(multiplicity.from, points[0]!, points[1] ?? points[0]!, theme));
  }
  if (multiplicity?.to) {
    texts.push(besideEnd(multiplicity.to, points[last]!, points[last - 1] ?? points[last]!, theme));
  }
  return texts;
}

/** Past the marker, to the right of a vertical line and above a horizontal one. */
function besideEnd(value: string, end: Point, next: Point, theme: SvgTheme): Drawn {
  const line = value.replace(/\s+/g, ' ');
  const { width, height } = textSize(line);
  const upright = end.x === next.x;
  const away = Math.sign(upright ? next.y - end.y : next.x - end.x) || 1;
  const anchor = !upright && away < 0 ? 'end' : undefined;
  const x = upright ? end.x + 10 : end.x + away * 20;
  const y = upright ? end.y + away * 14 : end.y - 11;
  return {
    svg: textElement(line, x, y, { size: 11, fill: theme.muted, anchor }),
    box: { x: anchor ? x - width : x, y: y - height / 2, width, height },
  };
}

/** The point halfway along a line. */
function middleOf(points: readonly Point[]): Point {
  let rest = points.slice(1).reduce((sum, point, i) => sum + distance(points[i]!, point), 0) / 2;
  for (let i = 1; i < points.length; i++) {
    const length = distance(points[i - 1]!, points[i]!);
    if (rest <= length) return toward(points[i - 1]!, points[i]!, rest);
    rest -= length;
  }
  return points[0]!;
}
