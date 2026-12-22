import type { Point, Rect, SvgOptions } from '@gravionlabs/cartouche-format';
import { alternativeText } from '../alternative';
import { num, roundedPath, textElement, textLines, type TextStyle } from '../svg/markup';
import { MARGIN, svgDocument } from '../svg/document';
import { markerAttribute } from '../svg/markers';
import { accentColor, type SvgTheme, THEMES } from '../svg/theme';
import { describeClassDiagram } from './describe';
import { layoutClassDiagram } from './layout';
import { classMarkerDefs, CLASS_RELATION_STYLES } from './markers';
import type { Class, ClassDiagram, Package, Relation } from './model';
import { CORNER, drawClassRelations, type RelationText } from './relations';
import { CARD, classCompartments, textSize } from './size';

const RADIUS = 6;
const ACCENT = 3;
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

  const { relations, texts } = drawClassRelations(diagram, layout);
  const lines = relations.map(({ relation, points }) =>
    relationLine(relation, points, theme, prefix),
  );
  const labels = texts.map((text) => textDrawing(text, theme));

  const drawn = [
    ...diagram.packages.map((p) => packageBox(p, rect(p.id), theme)),
    ...lines,
    ...diagram.classes.map((c) => classCard(c, rect(c.id), theme)),
    ...labels,
  ];
  const view = viewOf(drawn.map(({ box }) => box));

  return svgDocument(
    {
      name: diagram.name,
      alternative: alternativeText(diagram, describeClassDiagram(diagram)),
      idPrefix: prefix,
    },
    view,
    theme,
    classMarkerDefs(prefix, { line: theme.muted, hollow: theme.card }),
    drawn.map(({ svg }) => svg),
  );
}

/** What the boxes take together; without any, nothing within the margin. */
function viewOf(boxes: readonly Rect[]): Rect {
  if (boxes.length === 0) return { x: MARGIN, y: MARGIN, width: 0, height: 0 };
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y, width, height } of boxes) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + width);
    bottom = Math.max(bottom, y + height);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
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
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return {
    svg:
      `<path d="${roundedPath(points, CORNER)}" fill="none" stroke="${theme.muted}" stroke-width="1.5"` +
      `${dashed ? ' stroke-dasharray="6 4"' : ''}${markerAttribute('start', start, prefix)}${markerAttribute('end', end, prefix)}/>`,
    box: {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    },
  };
}

function textDrawing({ role, text, x, y, anchor, box }: RelationText, theme: SvgTheme): Drawn {
  if (role !== 'label') {
    return { svg: textElement(text, x, y, { size: 11, fill: theme.muted, anchor }), box };
  }
  const rows = textLines(text, x, box.y, CARD.line, {
    size: 12,
    fill: theme.text,
    anchor: 'middle',
  });
  return {
    svg: `<g><rect x="${num(box.x)}" y="${num(box.y)}" width="${num(box.width)}" height="${num(box.height)}" rx="4" fill="${theme.background}"/>${rows}</g>`,
    box,
  };
}
