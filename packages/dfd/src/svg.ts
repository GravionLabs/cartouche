import {
  accentColor,
  alternativeText,
  lineLabel,
  type Marker,
  markerAttribute,
  markerDefs,
  OPEN_ARROW,
  roundedPath,
  shapeLegend,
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
import { describeDataFlowDiagram } from './describe';
import { layoutDataFlowDiagram } from './layout';
import type { DataFlowDiagram, DataFlowElement } from './model';
import { inBoundaries } from './nesting';
import { dataFlowShape } from './shape';
import { DATA_FLOW_CARD, dataFlowTexts } from './size';

const NAMESPACE = 'dfd';
/** The radius of the corners of a line. */
const CORNER = 8;

/** The arrow of a flow that crosses a boundary is filled, and its line thick. */
const MARKERS = {
  arrow: OPEN_ARROW,
  crossing: {
    width: 14,
    height: 14,
    refX: 12,
    refY: 7,
    path: 'M1 1 L13 7 L1 13 Z',
    fill: 'line',
  },
} as const satisfies Record<string, Marker>;

/**
 * The diagram as a standalone SVG with a legend, from `layoutDataFlowDiagram`. The same diagram and
 * options give the same text. A flow from or to an element that does not exist is left out.
 */
export function renderDataFlowDiagramSvg(
  diagram: DataFlowDiagram,
  options: SvgOptions = {},
): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const { elements, routes, labels, crossings, legend, bounds } = layoutDataFlowDiagram(diagram);
  const nesting = nestingOf(inBoundaries(diagram.elements));

  // The outer boundaries first, so that what lies in them is on top.
  const boundaries = diagram.elements
    .filter(({ type }) => type === 'boundary')
    .map((element) => ({ element, depth: ancestorsOf(nesting, element.id).length }))
    .sort((a, b) => a.depth - b.depth)
    .map(({ element }) => element);
  const cards = diagram.elements.filter(({ type }) => type !== 'boundary');
  const line = (points: readonly Point[], crossing: boolean) =>
    flowLine(points, crossing, theme, prefix);

  const parts = [
    ...boundaries.map((element) => frame(element, elements.get(element.id)!, theme)),
    ...[...routes].map(([id, points]) => line(points, crossings.has(id))),
    ...cards.map((element) => card(element, elements.get(element.id)!, theme)),
    ...labels.map(({ text, x, box }) => lineLabel(text, x, box, DATA_FLOW_CARD.line, theme)),
  ];
  if (legend) {
    const sample = ({ look }: (typeof legend.entries)[number], box: Rect): string => {
      if (look !== 'flow' && look !== 'crossing') {
        return dataFlowShape(look, box, { fill: `fill="${theme.card}"`, color: theme.primary });
      }
      const y = box.y + box.height / 2;
      return line(
        [
          { x: box.x, y },
          { x: box.x + box.width, y },
        ],
        look === 'crossing',
      );
    };
    parts.push(shapeLegend(legend.box, legend.entries, sample, theme));
  }

  const colors = { arrow: theme.muted, crossing: theme.text };
  const defs = (['arrow', 'crossing'] as const).map((name) =>
    markerDefs(
      { [name]: MARKERS[name] },
      prefix,
      { line: colors[name], hollow: theme.card },
      NAMESPACE,
    ),
  );
  return svgDocument(
    {
      name: diagram.name,
      alternative: alternativeText(diagram, describeDataFlowDiagram(diagram)),
      idPrefix: prefix,
      background: options.background,
    },
    viewOf(legend ? [bounds] : []),
    theme,
    defs.join('\n'),
    parts,
  );
}

/** The line of a flow with its arrow. */
function flowLine(
  points: readonly Point[],
  crossing: boolean,
  theme: SvgTheme,
  prefix: string,
): string {
  const line = crossing
    ? `stroke="${theme.text}" stroke-width="3"`
    : `stroke="${theme.muted}" stroke-width="1.5"`;
  const arrow = markerAttribute('end', crossing ? 'crossing' : 'arrow', prefix, NAMESPACE);
  return `<path d="${roundedPath(points, CORNER)}" fill="none" ${line}${arrow}/>`;
}

/** An element with its name and description in its middle. */
function card(element: DataFlowElement, box: Rect, theme: SvgTheme): string {
  const { line, paddingY } = DATA_FLOW_CARD;
  const { name, description } = dataFlowTexts(element);
  const rows = [
    ...name.map((row) => [row, { size: 13, weight: 700 }] as const),
    ...description.map((row) => [row, { size: 12 }] as const),
  ].map(([row, style], index) =>
    textElement(row, box.x + box.width / 2, box.y + paddingY + (index + 0.5) * line, {
      ...style,
      fill: theme.text,
      anchor: 'middle',
    }),
  );
  const shape = dataFlowShape(element.type, box, {
    fill: `fill="${theme.card}"`,
    color: accentColor(element.color, theme),
  });
  return `<g>${shape}${rows.join('')}</g>`;
}

/** A boundary: a dashed frame with its name at the top left. */
function frame(element: DataFlowElement, box: Rect, theme: SvgTheme): string {
  const { line, paddingX, paddingY } = DATA_FLOW_CARD;
  const rows = dataFlowTexts(element).name.map((row, index) =>
    textElement(row, box.x + paddingX, box.y + paddingY + (index + 0.5) * line, {
      size: 13,
      weight: 700,
      fill: theme.text,
    }),
  );
  const shape = dataFlowShape('boundary', box, {
    fill: `fill="${theme.muted}" fill-opacity="0.06"`,
    color: accentColor(element.color, theme),
  });
  return `<g>${shape}${rows.join('')}</g>`;
}
