import { nestingOf, ancestorsOf } from '@gravionlabs/cartouche-format';
import {
  accentColor,
  alternativeText,
  type Comparison,
  type Drawn,
  FADED,
  legend as markLegend,
  lineBadges,
  lineLabel,
  markerAttribute,
  MARK_COLORS,
  markerDefs,
  MARKS,
  marked,
  num,
  type Paint,
  REMOVED_DASH,
  roundedPath,
  svgDocument,
  type SvgTheme,
  textColor,
  textElement,
  THEMES,
  viewOf,
} from '@gravionlabs/cartouche-drawing';
import type { Point, Rect, SvgOptions } from '@gravionlabs/cartouche-format';
import { describeC4Diagram } from './describe';
import { layoutC4Diagram } from './layout';
import { type C4Legend, C4_LEGEND } from './legend';
import { C4_MARKERS } from './markers';
import type { C4Diagram, C4Element, C4Relation } from './model';
import { c4Shape, type C4ShapePart } from './shape';
import { C4_CARD, c4Texts, insetsOf, type C4Look, lookOf } from './size';

const NAMESPACE = 'c4';
/** The radius of the corners of a line. */
const CORNER = 8;

/**
 * The diagram as a standalone SVG with a legend, from `layoutC4Diagram`. The same diagram and
 * options give the same text. A relation from or to an element that does not exist is left out.
 */
export function renderC4DiagramSvg(diagram: C4Diagram, options: SvgOptions = {}): string {
  return drawC4Diagram(diagram, options);
}

/**
 * {@link renderC4DiagramSvg}, with a `comparison` for a diagram that holds two states: what it marks
 * stands out, the rest is muted, and a second legend says what the marks mean.
 */
export function drawC4Diagram(
  diagram: C4Diagram,
  options: SvgOptions,
  comparison?: Comparison<C4Diagram>,
): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutC4Diagram(diagram);
  const nesting = nestingOf(diagram.elements);
  const rect = (id: string) => layout.elements.get(id)!;
  const paint: Paint | undefined = comparison && {
    marks: comparison.marks,
    colors: MARK_COLORS[options.theme ?? 'light'],
  };
  const stroke = (element: C4Element) => {
    // What a comparison does not mark has no color of its own.
    if (paint && !paint.marks.has(element)) return theme.border;
    if (element.color) return accentColor(element.color, theme);
    return element.external ? theme.muted : theme.primary;
  };
  /** A card or a frame, with the border and the sign of its mark. */
  const shaped = (element: C4Element, holds = false): string => {
    const box = rect(element.id);
    const draw = holds ? frame : card;
    const svg = draw(element, box, stroke(element), theme, textColor(theme, element, paint));
    const mark = paint?.marks.get(element);
    if (!mark) return svg;
    const look = lookOf(element, holds);
    const radius = look === 'person' ? C4_CARD.round : look === 'boundary' ? 8 : 4;
    return `<g>${svg}${marked(mark, box, radius, theme, paint!).svg}</g>`;
  };

  // The outer elements first, so that what lies in them is on top.
  const holders = diagram.elements
    .filter(({ id }) => nesting.childrenOf.has(id))
    .map((element) => ({ element, depth: ancestorsOf(nesting, element.id).length }))
    .sort((a, b) => a.depth - b.depth)
    .map(({ element }) => element);

  const relations = new Map(diagram.relations.map((relation) => [relation.id, relation]));
  const lines = [...layout.routes].map(([id, points]) => ({ link: relations.get(id)!, points }));

  const parts = [
    ...holders.map((element) => shaped(element, true)),
    ...lines.map(({ link, points }) => relationLine(link, points, theme, prefix, paint)),
    ...diagram.elements
      .filter(({ id }) => !nesting.childrenOf.has(id))
      .map((element) => shaped(element)),
    ...layout.labels.map(({ linkId, text, x, box }) =>
      lineLabel(text, x, box, C4_CARD.line, theme, textColor(theme, relations.get(linkId)!, paint)),
    ),
    ...(layout.legend ? [legend(layout.legend, theme)] : []),
  ];

  const drawn: Drawn[] = paint
    ? lineBadges(
        lines.map((line) => ({
          ...line,
          label: layout.labels.find(({ linkId }) => linkId === line.link.id)?.box,
        })),
        theme,
        paint,
      )
    : [];
  let view = viewOf(layout.legend ? [layout.bounds] : []);
  if (paint) {
    const key = markLegend(view, theme, paint.colors);
    drawn.push(key);
    view = viewOf([view, key.box]);
  }

  const defs = (idPrefix: string, line: string) =>
    markerDefs(C4_MARKERS, idPrefix, { line, hollow: theme.card }, NAMESPACE);
  const alternative = alternativeText(diagram, describeC4Diagram(comparison?.now ?? diagram));
  return svgDocument(
    {
      name: diagram.name,
      alternative: [comparison?.summary, alternative].filter(Boolean).join(' '),
      idPrefix: prefix,
      background: options.background,
    },
    view,
    theme,
    [
      defs(prefix, theme.muted),
      ...(paint ? MARKS.map((mark) => defs(`${prefix}${mark}-`, paint.colors[mark])) : []),
    ].join('\n'),
    [...parts, ...drawn.map(({ svg }) => svg)],
  );
}

/** The line of a relation with its arrow, in the color of its mark. */
function relationLine(
  relation: C4Relation,
  points: readonly Point[],
  theme: SvgTheme,
  prefix: string,
  paint?: Paint,
): string {
  const mark = paint?.marks.get(relation);
  const line = mark
    ? `stroke="${paint!.colors[mark]}" stroke-width="2"`
    : `stroke="${theme.muted}" stroke-width="1.5"${paint ? ` opacity="${FADED}"` : ''}`;
  const dash = mark === 'removed' ? ` stroke-dasharray="${REMOVED_DASH}"` : '';
  const arrow = markerAttribute('end', 'arrow', mark ? `${prefix}${mark}-` : prefix, NAMESPACE);
  return `<path d="${roundedPath(points, CORNER)}" fill="none" ${line}${dash}${arrow}/>`;
}

const rectangle = ({ x, y, width, height }: Rect, radius: number, attributes: string): string =>
  `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${num(radius)}" ${attributes}/>`;

/** A part of a shape as an element of the SVG. */
function element(part: C4ShapePart, attributes: string): string {
  if (part.type === 'path') return `<path d="${part.d}" ${attributes}/>`;
  if (part.type === 'rect') return rectangle(part, part.radius, attributes);
  return `<circle cx="${num(part.cx)}" cy="${num(part.cy)}" r="${num(part.r)}" ${attributes}/>`;
}

/** The parts of `c4Shape`, each drawn as its role says. */
function shape(
  look: C4Look,
  box: Rect,
  { external, color, fill }: { external: boolean; color: string; fill: string },
): string {
  const line = `stroke="${color}" stroke-width="1.5"`;
  const dashed = look === 'boundary' ? ' stroke-dasharray="12 6"' : '';
  const attributes = {
    body: `${fill} ${line}${dashed}`,
    second: `fill="none" stroke="${color}"`,
    line: `fill="none" ${line}`,
    dot: `fill="${color}"`,
  };
  return c4Shape(look, box, external)
    .map((part) => element(part, attributes[part.role]))
    .join('');
}

/** A card with its name, type and description in its middle. */
function card(element: C4Element, box: Rect, color: string, theme: SvgTheme, ink: string): string {
  const look = lookOf(element);
  const { line, paddingY } = C4_CARD;
  const { top, left, right } = insetsOf(look);
  const texts = c4Texts(element);
  const middle = box.x + left + (box.width - left - right) / 2;
  const rows = [
    ...texts.name.map((row) => [row, { size: 13, weight: 700, fill: ink }] as const),
    ...texts.type.map((row) => [row, { size: 11, fill: theme.muted }] as const),
    ...texts.description.map((row) => [row, { size: 12, fill: ink }] as const),
  ].map(([row, style], index) =>
    textElement(row, middle, box.y + top + paddingY + (index + 0.5) * line, {
      ...style,
      anchor: 'middle',
    }),
  );
  const drawn = shape(look, box, {
    external: element.external === true,
    color,
    fill: `fill="${theme.card}"`,
  });
  return `<g>${drawn}${rows.join('')}</g>`;
}

/** An element with others inside, and a boundary: a dashed frame with its heading at the left. */
function frame(element: C4Element, box: Rect, color: string, theme: SvgTheme, ink: string): string {
  const { line, paddingX, paddingY } = C4_CARD;
  const texts = c4Texts(element, true);
  const rows = [...texts.name, ...texts.type].map((row, index) =>
    textElement(
      row,
      box.x + paddingX,
      box.y + paddingY + (index + 0.5) * line,
      index < texts.name.length
        ? { size: 13, weight: 700, fill: ink }
        : { size: 11, fill: theme.muted },
    ),
  );
  const drawn = shape('boundary', box, {
    external: element.external === true,
    color,
    fill: `fill="${theme.muted}" fill-opacity="0.06"`,
  });
  return `<g>${drawn}${rows.join('')}</g>`;
}

function legend({ box, entries }: C4Legend, theme: SvgTheme): string {
  const { padding, row, swatch, gap, title } = C4_LEGEND;
  const x = box.x + padding;
  const middle = (index: number) => box.y + padding + (index + 0.5) * row;
  const rows = entries.map(({ look, external, text }, index) => {
    const y = middle(index + 1);
    const sample = shape(
      look,
      { x, y: y - swatch.height / 2, ...swatch },
      { external, color: external ? theme.muted : theme.primary, fill: `fill="${theme.card}"` },
    );
    const name = textElement(text, x + swatch.width + gap, y, { size: 12, fill: theme.text });
    return sample + name;
  });
  const frameOf = rectangle(box, 6, `fill="${theme.background}" stroke="${theme.border}"`);
  const head = textElement(title, x, middle(0), { size: 13, weight: 700, fill: theme.text });
  return `<g>${frameOf}${head}${rows.join('')}</g>`;
}
