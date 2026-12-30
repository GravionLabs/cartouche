import {
  accentColor,
  alternativeText,
  annotationSentence,
  type Comparison,
  type Drawn,
  drawAnnotations,
  FADED,
  legend,
  lineBadges,
  lineLabel,
  markerAttribute,
  markerDefs,
  MARK_COLORS,
  marked,
  MARKS,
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
import {
  ancestorsOf,
  nestingOf,
  type Point,
  type Rect,
  type SvgOptions,
} from '@gravionlabs/cartouche-format';
import { describeFlowchart } from './describe';
import { layoutFlowchart } from './layout';
import { FLOWCHART_MARKERS } from './markers';
import type { Flowchart, FlowchartLine, FlowchartNode } from './model';
import { flowchartOutline } from './shape';
import { FLOWCHART_CARD, shapeOf } from './size';

const NAMESPACE = 'flowchart';
/** The radius of the corners of a line. */
const CORNER = 8;

/**
 * The flowchart as a standalone SVG, from `layoutFlowchart`. The same flowchart and options give
 * the same text. A line from or to a node that does not exist is left out.
 */
export function renderFlowchartSvg(flowchart: Flowchart, options: SvgOptions = {}): string {
  return drawFlowchart(flowchart, options);
}

/**
 * {@link renderFlowchartSvg}, with a `comparison` for a flowchart that holds two states: what it
 * marks stands out, the rest is muted, and a legend says what the marks mean.
 */
export function drawFlowchart(
  flowchart: Flowchart,
  options: SvgOptions,
  comparison?: Comparison<Flowchart>,
): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutFlowchart(flowchart);
  const nesting = nestingOf(flowchart.nodes);
  const rect = (id: string) => layout.elements.get(id)!;
  const paint: Paint | undefined = comparison && {
    marks: comparison.marks,
    colors: MARK_COLORS[options.theme ?? 'light'],
  };

  // The outer frames first, so that what lies in them is on top.
  const frames = flowchart.nodes
    .filter(({ id }) => layout.frames.has(id))
    .map((node) => ({ node, depth: ancestorsOf(nesting, node.id).length }))
    .sort((a, b) => a.depth - b.depth);
  const lines = new Map(flowchart.lines.map((line) => [line.id, line]));
  const routes = [...layout.routes].map(([id, points]) => ({ link: lines.get(id)!, points }));

  const { annotations } = layout;
  const { behind = [], front = [] } = annotations
    ? drawAnnotations(flowchart.annotations ?? [], annotations, theme, paint)
    : {};

  const drawn: Drawn[] = [
    ...behind,
    ...frames.map(({ node }) =>
      withMark(node, rect(node.id), frame(node, rect(node.id), theme, paint), theme, paint),
    ),
    ...routes.map(({ link, points }) => ({
      svg: connector(link, points, theme, prefix, paint),
      box: rect(link.id),
    })),
    ...flowchart.nodes
      .filter(({ id }) => !layout.frames.has(id))
      .map((node) =>
        withMark(node, rect(node.id), card(node, rect(node.id), theme, paint), theme, paint),
      ),
    ...layout.labels.map(({ linkId, text, x, box }) => {
      const color = textColor(theme, lines.get(linkId)!, paint);
      return { svg: lineLabel(text, x, box, FLOWCHART_CARD.line, theme, color), box };
    }),
    ...front,
    ...(paint
      ? lineBadges(
          routes.map(({ link, points }) => ({
            link,
            points,
            label: layout.labels.find(({ linkId }) => linkId === link.id)?.box,
          })),
          theme,
          paint,
        )
      : []),
  ];
  // The bounds of the layout hold all of it but the signs of a comparison.
  let view = viewOf(
    layout.elements.size > 0 ? [layout.bounds, ...(paint ? drawn.map(({ box }) => box) : [])] : [],
  );
  if (paint) {
    const key = legend(view, theme, paint.colors);
    drawn.push(key);
    view = viewOf([view, key.box]);
  }

  const alternative = alternativeText(flowchart, describeFlowchart(comparison?.now ?? flowchart));
  const defs = (idPrefix: string, line: string) =>
    markerDefs(FLOWCHART_MARKERS, idPrefix, { line, hollow: theme.card }, NAMESPACE);
  return svgDocument(
    {
      name: flowchart.name,
      alternative: [
        comparison?.summary,
        alternative,
        annotations && annotationSentence(flowchart.annotations ?? [], annotations, paint),
      ]
        .filter(Boolean)
        .join(' '),
      idPrefix: prefix,
      background: options.background,
    },
    view,
    theme,
    [
      defs(prefix, theme.muted),
      ...(paint ? MARKS.map((mark) => defs(`${prefix}${mark}-`, paint.colors[mark])) : []),
    ].join('\n'),
    drawn.map(({ svg }) => svg),
  );
}

/** A node, with the border of its mark around it. */
function withMark(
  node: FlowchartNode,
  box: Rect,
  parts: string,
  theme: SvgTheme,
  paint?: Paint,
): Drawn {
  const mark = paint?.marks.get(node);
  const sign = mark && marked(mark, box, FLOWCHART_CARD.radius, theme, paint!);
  return { svg: `<g>${parts}${sign?.svg ?? ''}</g>`, box: sign?.box ?? box };
}

/** The color of a node; what a comparison does not mark has none. */
const colorOf = (node: FlowchartNode, paint?: Paint): FlowchartNode['color'] =>
  paint && !paint.marks.get(node) ? undefined : node.color;

/** The line with its arrows; dotted and thick as its style says. */
function connector(
  line: FlowchartLine,
  points: readonly Point[],
  theme: SvgTheme,
  prefix: string,
  paint?: Paint,
): string {
  const { style, arrow } = line;
  const mark = paint?.marks.get(line);
  const width = style === 'thick' ? 3.5 : mark ? 2 : 1.5;
  // What was removed has its own dashes, also a dotted line.
  const dashes = mark === 'removed' ? REMOVED_DASH : style === 'dotted' ? '2 4' : undefined;
  const dash = dashes ? ` stroke-dasharray="${dashes}"` : '';
  const faded = paint && !mark ? ` opacity="${FADED}"` : '';
  const markers = mark ? `${prefix}${mark}-` : prefix;
  const marker = (place: 'start' | 'end', name: string | undefined) =>
    markerAttribute(place, name, markers, NAMESPACE);
  const ends =
    marker('start', arrow === 'both' ? 'arrow-start' : undefined) +
    marker('end', arrow === 'none' ? undefined : 'arrow');
  const color = mark ? paint!.colors[mark] : theme.muted;
  return `<path d="${roundedPath(points, CORNER)}" fill="none" stroke="${color}" stroke-width="${width}"${faded}${dash}${ends}/>`;
}

const rectangle = ({ x, y, width, height }: Rect, radius: number, attributes: string): string =>
  `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${num(radius)}" ${attributes}/>`;

/** The outline of the shape of a node, with what else tells it apart. */
function outline(node: FlowchartNode, box: Rect, attributes: string, stroke: string): string {
  const { x, y, width, height } = box;
  const path = (d: string, paint = attributes) => `<path d="${d}" ${paint}/>`;
  const line = `fill="none" stroke="${stroke}" stroke-width="1.5"`;
  const { radius } = FLOWCHART_CARD;
  const shape = shapeOf(node);
  const { outline: d, detail } = flowchartOutline(shape, box);
  const inner = detail === undefined ? '' : path(detail, line);
  switch (shape) {
    case 'process':
      return rectangle(box, radius, attributes);
    case 'terminator':
      return rectangle(box, height / 2, attributes);
    case 'subprocess':
      return rectangle(box, radius, attributes) + inner;
    case 'circle':
      return `<circle cx="${num(x + width / 2)}" cy="${num(y + height / 2)}" r="${num(width / 2)}" ${attributes}/>`;
    default:
      return path(d) + inner;
  }
}

/** The rows of a text, `x` and `y` of each as `place` says. */
const rows = (
  text: string,
  place: (index: number) => Point,
  style: Parameters<typeof textElement>[3],
): string =>
  text
    .split('\n')
    .map((row, index) => textElement(row, place(index).x, place(index).y, style))
    .join('');

/** A node: its shape with its text in the middle. */
function card(node: FlowchartNode, box: Rect, theme: SvgTheme, paint?: Paint): string {
  const own = colorOf(node, paint);
  const plain = paint && !paint.marks.get(node) ? theme.border : theme.primary;
  const stroke = own ? accentColor(own, theme) : plain;
  const { line, lid } = FLOWCHART_CARD;
  // The text of a database is below its upper end.
  const inset = shapeOf(node) === 'database' ? (2 * lid - lid / 2) / 2 : 0;
  const count = node.text.split('\n').length;
  const top = box.y + inset + (box.height - count * line) / 2;
  const shape = outline(
    node,
    box,
    `fill="${theme.card}" stroke="${stroke}" stroke-width="1.5"`,
    stroke,
  );
  const text = rows(node.text, (i) => ({ x: box.x + box.width / 2, y: top + (i + 0.5) * line }), {
    size: 13,
    weight: 700,
    anchor: 'middle',
    fill: textColor(theme, node, paint),
  });
  return `${shape}${text}`;
}

/** A group, and what holds others: a frame with its text at the top left. */
function frame(node: FlowchartNode, box: Rect, theme: SvgTheme, paint?: Paint): string {
  const own = colorOf(node, paint);
  const stroke = own ? accentColor(own, theme) : theme.border;
  const { line, paddingX, paddingY, radius } = FLOWCHART_CARD;
  const shape = rectangle(
    box,
    radius,
    `fill="${theme.muted}" fill-opacity="0.06" stroke="${stroke}" stroke-width="1.5"`,
  );
  const text = rows(
    node.text,
    (i) => ({ x: box.x + paddingX, y: box.y + paddingY + (i + 0.5) * line }),
    { size: 13, weight: 700, fill: textColor(theme, node, paint) },
  );
  return `${shape}${text}`;
}
