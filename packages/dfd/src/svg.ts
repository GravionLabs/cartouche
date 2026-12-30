import {
  accentColor,
  alternativeText,
  annotationSentence,
  type Comparison,
  type Drawn,
  drawAnnotations,
  FADED,
  legend as markLegend,
  lineBadges,
  lineLabel,
  markerAttribute,
  MARK_COLORS,
  markerDefs,
  MARKS,
  marked,
  type Paint,
  REMOVED_DASH,
  roundedPath,
  shapeLegend,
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
import { describeDataFlowDiagram } from './describe';
import { layoutDataFlowDiagram, layoutWithCrossings } from './layout';
import { DATA_FLOW_MARKERS } from './markers';
import type { DataFlow, DataFlowDiagram, DataFlowElement } from './model';
import { inBoundaries } from './nesting';
import { dataFlowShape, radiusOf } from './shape';
import { DATA_FLOW_CARD, dataFlowTexts } from './size';

const NAMESPACE = 'dfd';
/** The radius of the corners of a line. */
const CORNER = 8;

/**
 * The diagram as a standalone SVG with a legend, from `layoutDataFlowDiagram`. The same diagram and
 * options give the same text. A flow from or to an element that does not exist is left out.
 */
export function renderDataFlowDiagramSvg(
  diagram: DataFlowDiagram,
  options: SvgOptions = {},
): string {
  return drawDataFlowDiagram(diagram, options);
}

/** What a drawing of two states needs beside the marks. */
export interface DataFlowComparison extends Comparison<DataFlowDiagram> {
  /** The flows that are drawn as crossing a boundary. */
  readonly crossings: ReturnType<typeof layoutDataFlowDiagram>['crossings'];
}

/**
 * {@link renderDataFlowDiagramSvg}, with a `comparison` for a diagram that holds two states: what it
 * marks stands out, the rest is muted, and a second legend says what the marks mean.
 */
export function drawDataFlowDiagram(
  diagram: DataFlowDiagram,
  options: SvgOptions,
  comparison?: DataFlowComparison,
): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const { elements, routes, labels, crossings, legend, bounds, annotations } = comparison
    ? layoutWithCrossings(diagram, comparison.crossings)
    : layoutDataFlowDiagram(diagram);
  const paint: Paint | undefined = comparison && {
    marks: comparison.marks,
    colors: MARK_COLORS[options.theme ?? 'light'],
  };
  const nesting = nestingOf(inBoundaries(diagram.elements));

  // The outer boundaries first, so that what lies in them is on top.
  const boundaries = diagram.elements
    .filter(({ type }) => type === 'boundary')
    .map((element) => ({ element, depth: ancestorsOf(nesting, element.id).length }))
    .sort((a, b) => a.depth - b.depth)
    .map(({ element }) => element);
  const cards = diagram.elements.filter(({ type }) => type !== 'boundary');
  const flows = new Map(diagram.flows.map((flow) => [flow.id, flow]));
  const lines = [...routes].map(([id, points]) => ({ link: flows.get(id)!, points }));
  /** An element with the border and the sign of its mark. */
  const shaped = (element: DataFlowElement, draw: typeof card): string => {
    const box = elements.get(element.id)!;
    // What a comparison does not mark has no color of its own.
    const color =
      paint && !paint.marks.has(element) ? theme.border : accentColor(element.color, theme);
    const svg = draw(element, box, color, theme, textColor(theme, element, paint));
    const mark = paint?.marks.get(element);
    if (!mark) return svg;
    const radius = radiusOf(element.type, box);
    return `<g>${svg}${marked(mark, box, radius, theme, paint!).svg}</g>`;
  };

  const { behind = [], front = [] } = annotations
    ? drawAnnotations(diagram.annotations ?? [], annotations, theme, paint)
    : {};

  const parts = [
    ...behind.map(({ svg }) => svg),
    ...boundaries.map((element) => shaped(element, frame)),
    ...lines.map(({ link, points }) =>
      flowLine(points, crossings.has(link.id), theme, prefix, paint, link),
    ),
    ...cards.map((element) => shaped(element, card)),
    ...labels.map(({ linkId, text, x, box }) =>
      lineLabel(
        text,
        x,
        box,
        DATA_FLOW_CARD.line,
        theme,
        textColor(theme, flows.get(linkId)!, paint),
      ),
    ),
    ...front.map(({ svg }) => svg),
  ];
  if (legend) {
    const sample = ({ look }: (typeof legend.entries)[number], box: Rect): string => {
      if (look !== 'flow' && look !== 'crossing') {
        return dataFlowShape(look, box, { fill: `fill="${theme.card}"`, color: theme.primary });
      }
      const y = box.y + box.height / 2;
      return flowLine(
        [
          { x: box.x, y },
          { x: box.x + box.width, y },
        ],
        look === 'crossing',
        theme,
        prefix,
      );
    };
    parts.push(shapeLegend(legend.box, legend.entries, sample, theme));
  }

  const drawn: Drawn[] = paint
    ? lineBadges(
        lines.map((line) => ({
          ...line,
          label: labels.find(({ linkId }) => linkId === line.link.id)?.box,
        })),
        theme,
        paint,
      )
    : [];
  let view = viewOf(elements.size > 0 ? [bounds] : []);
  if (paint) {
    const key = markLegend(view, theme, paint.colors);
    drawn.push(key);
    view = viewOf([view, key.box]);
  }

  const defs = (idPrefix: string, colors: Record<keyof typeof DATA_FLOW_MARKERS, string>) =>
    (['arrow', 'crossing'] as const).map((name) =>
      markerDefs(
        { [name]: DATA_FLOW_MARKERS[name] },
        idPrefix,
        { line: colors[name], hollow: theme.card },
        NAMESPACE,
      ),
    );
  const alternative = alternativeText(diagram, describeDataFlowDiagram(comparison?.now ?? diagram));
  return svgDocument(
    {
      name: diagram.name,
      alternative: [
        comparison?.summary,
        alternative,
        annotations && annotationSentence(diagram.annotations ?? [], annotations, paint),
      ]
        .filter(Boolean)
        .join(' '),
      idPrefix: prefix,
      background: options.background,
    },
    view,
    theme,
    [
      ...defs(prefix, { arrow: theme.muted, crossing: theme.text }),
      ...(paint
        ? MARKS.flatMap((mark) =>
            defs(`${prefix}${mark}-`, { arrow: paint.colors[mark], crossing: paint.colors[mark] }),
          )
        : []),
    ].join('\n'),
    [...parts, ...drawn.map(({ svg }) => svg)],
  );
}

/** The line of a flow with its arrow, in the color of its mark. */
function flowLine(
  points: readonly Point[],
  crossing: boolean,
  theme: SvgTheme,
  prefix: string,
  paint?: Paint,
  flow?: DataFlow,
): string {
  const mark = flow && paint?.marks.get(flow);
  const color = mark ? paint!.colors[mark] : crossing ? theme.text : theme.muted;
  // The legend of the shapes is no part of either state, so it is not faded.
  const faded = paint && flow && !mark ? ` opacity="${FADED}"` : '';
  const width = crossing ? 3 : mark ? 2 : 1.5;
  const dash = mark === 'removed' ? ` stroke-dasharray="${REMOVED_DASH}"` : '';
  const arrow = markerAttribute(
    'end',
    crossing ? 'crossing' : 'arrow',
    mark ? `${prefix}${mark}-` : prefix,
    NAMESPACE,
  );
  return `<path d="${roundedPath(points, CORNER)}" fill="none" stroke="${color}" stroke-width="${width}"${faded}${dash}${arrow}/>`;
}

/** An element with its name and description in its middle. */
function card(
  element: DataFlowElement,
  box: Rect,
  color: string,
  theme: SvgTheme,
  ink: string,
): string {
  const { line, paddingY } = DATA_FLOW_CARD;
  const { name, description } = dataFlowTexts(element);
  const rows = [
    ...name.map((row) => [row, { size: 13, weight: 700 }] as const),
    ...description.map((row) => [row, { size: 12 }] as const),
  ].map(([row, style], index) =>
    textElement(row, box.x + box.width / 2, box.y + paddingY + (index + 0.5) * line, {
      ...style,
      fill: ink,
      anchor: 'middle',
    }),
  );
  const shape = dataFlowShape(element.type, box, {
    fill: `fill="${theme.card}"`,
    color,
  });
  return `<g>${shape}${rows.join('')}</g>`;
}

/** A boundary: a dashed frame with its name at the top left. */
function frame(
  element: DataFlowElement,
  box: Rect,
  color: string,
  theme: SvgTheme,
  ink: string,
): string {
  const { line, paddingX, paddingY } = DATA_FLOW_CARD;
  const rows = dataFlowTexts(element).name.map((row, index) =>
    textElement(row, box.x + paddingX, box.y + paddingY + (index + 0.5) * line, {
      size: 13,
      weight: 700,
      fill: ink,
    }),
  );
  const shape = dataFlowShape('boundary', box, {
    fill: `fill="${theme.muted}" fill-opacity="0.06"`,
    color,
  });
  return `<g>${shape}${rows.join('')}</g>`;
}
