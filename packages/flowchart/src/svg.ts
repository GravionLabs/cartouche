import {
  accentColor,
  alternativeText,
  cylinder,
  diamond,
  lineLabel,
  markerAttribute,
  markerDefs,
  num,
  roundedPath,
  svgDocument,
  type SvgTheme,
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
import { FLOWCHART_CARD, shapeOf } from './size';

const NAMESPACE = 'flowchart';
/** The radius of the corners of a line. */
const CORNER = 8;

/**
 * The flowchart as a standalone SVG, from `layoutFlowchart`. The same flowchart and options give
 * the same text. A line from or to a node that does not exist is left out.
 */
export function renderFlowchartSvg(flowchart: Flowchart, options: SvgOptions = {}): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutFlowchart(flowchart);
  const nesting = nestingOf(flowchart.nodes);
  const rect = (id: string) => layout.elements.get(id)!;

  // The outer frames first, so that what lies in them is on top.
  const frames = flowchart.nodes
    .filter(({ id }) => layout.frames.has(id))
    .map((node) => ({ node, depth: ancestorsOf(nesting, node.id).length }))
    .sort((a, b) => a.depth - b.depth);
  const lines = new Map(flowchart.lines.map((line) => [line.id, line]));

  const parts = [
    ...frames.map(({ node }) => frame(node, rect(node.id), theme)),
    ...[...layout.routes].map(([id, points]) => connector(lines.get(id)!, points, theme, prefix)),
    ...flowchart.nodes
      .filter(({ id }) => !layout.frames.has(id))
      .map((node) => card(node, rect(node.id), theme)),
    ...layout.labels.map(({ text, x, box }) => lineLabel(text, x, box, FLOWCHART_CARD.line, theme)),
  ];

  return svgDocument(
    {
      name: flowchart.name,
      alternative: alternativeText(flowchart, describeFlowchart(flowchart)),
      idPrefix: prefix,
    },
    viewOf(flowchart.nodes.length > 0 ? [layout.bounds] : []),
    theme,
    markerDefs(FLOWCHART_MARKERS, prefix, { line: theme.muted, hollow: theme.card }, NAMESPACE),
    parts,
  );
}

/** The line with its arrows; dotted and thick as its style says. */
function connector(
  { style, arrow }: FlowchartLine,
  points: readonly Point[],
  theme: SvgTheme,
  prefix: string,
): string {
  const width = style === 'thick' ? 3.5 : 1.5;
  const dash = style === 'dotted' ? ' stroke-dasharray="2 4"' : '';
  const marker = (place: 'start' | 'end', name: string | undefined) =>
    markerAttribute(place, name, prefix, NAMESPACE);
  const ends =
    marker('start', arrow === 'both' ? 'arrow-start' : undefined) +
    marker('end', arrow === 'none' ? undefined : 'arrow');
  return `<path d="${roundedPath(points, CORNER)}" fill="none" stroke="${theme.muted}" stroke-width="${width}"${dash}${ends}/>`;
}

const rectangle = ({ x, y, width, height }: Rect, radius: number, attributes: string): string =>
  `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${num(radius)}" ${attributes}/>`;

/** The outline of the shape of a node, with what else tells it apart. */
function outline(node: FlowchartNode, box: Rect, attributes: string, stroke: string): string {
  const { x, y, width, height } = box;
  const path = (d: string, paint = attributes) => `<path d="${d}" ${paint}/>`;
  const line = `fill="none" stroke="${stroke}" stroke-width="1.5"`;
  const { radius, slant, lid, bar } = FLOWCHART_CARD;
  switch (shapeOf(node)) {
    case 'process':
      return rectangle(box, radius, attributes);
    case 'decision':
      return path(diamond(box));
    case 'terminator':
      return rectangle(box, height / 2, attributes);
    case 'input-output':
      return path(
        `M${num(x + slant)} ${num(y)}H${num(x + width)}L${num(x + width - slant)} ${num(y + height)}H${num(x)}Z`,
      );
    case 'database': {
      const { body, rim } = cylinder(box, lid);
      return path(body) + path(rim, line);
    }
    case 'subprocess': {
      const sides = [x + bar, x + width - bar]
        .map((at) => `M${num(at)} ${num(y)}V${num(y + height)}`)
        .join('');
      return rectangle(box, radius, attributes) + path(sides, line);
    }
    case 'circle':
      return `<circle cx="${num(x + width / 2)}" cy="${num(y + height / 2)}" r="${num(width / 2)}" ${attributes}/>`;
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
function card(node: FlowchartNode, box: Rect, theme: SvgTheme): string {
  const stroke = node.color ? accentColor(node.color, theme) : theme.primary;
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
    fill: theme.text,
  });
  return `<g>${shape}${text}</g>`;
}

/** A group, and what holds others: a frame with its text at the top left. */
function frame(node: FlowchartNode, box: Rect, theme: SvgTheme): string {
  const stroke = node.color ? accentColor(node.color, theme) : theme.border;
  const { line, paddingX, paddingY, radius } = FLOWCHART_CARD;
  const shape = rectangle(
    box,
    radius,
    `fill="${theme.muted}" fill-opacity="0.06" stroke="${stroke}" stroke-width="1.5"`,
  );
  const text = rows(
    node.text,
    (i) => ({ x: box.x + paddingX, y: box.y + paddingY + (i + 0.5) * line }),
    { size: 13, weight: 700, fill: theme.text },
  );
  return `<g>${shape}${text}</g>`;
}
