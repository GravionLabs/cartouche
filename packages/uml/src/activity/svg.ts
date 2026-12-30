import {
  accentColor,
  bar,
  alternativeText,
  annotationSentence,
  drawAnnotations,
  BADGE,
  badge,
  type Comparison,
  diamond,
  dot,
  type Drawn,
  FADED,
  legend,
  lineLabel,
  markerAttribute,
  markerDefs,
  type Mark,
  MARK_COLORS,
  MARKS,
  middle,
  num,
  OPEN_ARROW,
  outline,
  type Paint,
  REMOVED_DASH,
  roundedPath,
  svgDocument,
  textElement,
  textLines,
  type SvgTheme,
  THEMES,
  viewOf,
} from '@gravionlabs/cartouche-drawing';
import type { Point, Rect, SvgOptions } from '@gravionlabs/cartouche-format';
import { describeActivityPicture } from './describe';
import { type ActivityFlowDrawing, type ActivityText, CORNER, drawActivityFlows } from './flows';
import type { ActivityLaneBand } from './lanes';
import { layoutActivityDiagram } from './layout';
import type { ActivityDiagram, ActivityFlow, ActivityLane, ActivityNode } from './model';
import { ACTIVITY_CARD } from './size';

const RADIUS = 12;
const NAMESPACE = 'activity';
/** How far the border of a mark stands off a dot, a diamond or a bar. */
const MARK_GAP = 3;

/**
 * The diagram as a standalone SVG, from `layoutActivityDiagram`. The same diagram and options give
 * the same text. A flow from or to a node that does not exist is left out.
 */
export function renderActivityDiagramSvg(
  diagram: ActivityDiagram,
  options: SvgOptions = {},
): string {
  return drawActivityDiagram(diagram, options);
}

/**
 * {@link renderActivityDiagramSvg}, with a `comparison` for a diagram that holds two states: what it
 * marks stands out, the rest is muted, and a legend says what the marks mean.
 */
export function drawActivityDiagram(
  diagram: ActivityDiagram,
  options: SvgOptions,
  comparison?: Comparison<ActivityDiagram>,
): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutActivityDiagram(diagram);
  const { flows, names, guards } = drawActivityFlows(diagram, layout);
  const paint: Paint | undefined = comparison && {
    marks: comparison.marks,
    colors: MARK_COLORS[options.theme ?? 'light'],
  };
  const nodes = new Map(diagram.nodes.map((node) => [node.id, node]));
  const drawnFlows = new Map(flows.map(({ flow }) => [flow.id, flow]));

  const { annotations } = layout;
  const { behind = [], front = [] } = annotations
    ? drawAnnotations(diagram.annotations ?? [], annotations, theme, paint)
    : {};

  const drawn: Drawn[] = [
    ...behind,
    ...(layout.lanes ?? []).map((band, i) => laneShape(band, diagram.lanes![i]!, theme, paint)),
    ...flows.map(({ flow, points }) => flowLine(flow, points, theme, prefix, paint)),
    ...diagram.nodes.map((node) => nodeShape(node, layout.elements.get(node.id)!, theme, paint)),
    ...names.map((name) => decisionName(name, nodes.get(name.elementId)!, theme, paint)),
    ...guards.map(({ elementId, text, x, box }) => ({
      svg: lineLabel(
        text,
        x,
        box,
        ACTIVITY_CARD.line,
        theme,
        textColor(theme, drawnFlows.get(elementId)!, paint),
      ),
      box,
    })),
    ...(paint ? flowBadges(flows, guards, theme, paint) : []),
    ...front,
  ];
  let view = viewOf(drawn.map(({ box }) => box));
  if (paint) {
    const key = legend(view, theme, paint.colors);
    drawn.push(key);
    view = viewOf([view, key.box]);
  }

  const alternative = alternativeText(diagram, describeActivityPicture(comparison?.now ?? diagram));
  const defs = (idPrefix: string, line: string) =>
    markerDefs({ arrow: OPEN_ARROW }, idPrefix, { line, hollow: theme.card }, NAMESPACE);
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
      defs(prefix, theme.muted),
      ...(paint ? MARKS.map((mark) => defs(`${prefix}${mark}-`, paint.colors[mark])) : []),
    ].join('\n'),
    drawn.map(({ svg }) => svg),
  );
}

/** Muted for what a comparison does not mark. */
const textColor = (theme: SvgTheme, element: object, paint?: Paint): string =>
  paint && !paint.marks.get(element) ? theme.muted : theme.text;

const badgeBox = (x: number, y: number): Rect => ({
  x: x - BADGE,
  y: y - BADGE,
  width: 2 * BADGE,
  height: 2 * BADGE,
});

/** A badge for each marked flow, beside its guard or else in the middle of its line. */
function flowBadges(
  flows: ActivityFlowDrawing['flows'],
  guards: readonly ActivityText[],
  theme: SvgTheme,
  { marks, colors }: Paint,
): Drawn[] {
  return flows.flatMap(({ flow, points }) => {
    const mark = marks.get(flow);
    if (!mark) return [];
    const guard = guards.find(({ elementId }) => elementId === flow.id);
    const { x, y } = guard
      ? { x: guard.box.x - BADGE, y: guard.box.y + guard.box.height / 2 }
      : middle(points);
    return [{ svg: badge(mark, x, y, colors, theme), box: badgeBox(x, y) }];
  });
}

/** The border of a mark with its sign in the upper left corner. */
function marked(mark: Mark, box: Rect, radius: number, theme: SvgTheme, { colors }: Paint): Drawn {
  const { x, y, width, height } = box;
  return {
    svg: outline(mark, box, radius, colors) + badge(mark, x, y, colors, theme),
    box: { x: x - BADGE, y: y - BADGE, width: width + BADGE, height: height + BADGE },
  };
}

/** The border of a lane, with the line under its name and the name. */
function laneShape(
  { name, heading, ...box }: ActivityLaneBand,
  lane: ActivityLane,
  theme: SvgTheme,
  paint?: Paint,
): Drawn {
  const { x, y, width, height } = box;
  // The side of the heading that faces the nodes.
  const inner =
    heading.width < width
      ? `M${num(heading.x === x ? x + heading.width : heading.x)} ${num(y)}v${num(height)}`
      : `M${num(x)} ${num(heading.y === y ? y + heading.height : heading.y)}h${num(width)}`;
  const top = heading.y + (heading.height - name.split('\n').length * ACTIVITY_CARD.line) / 2;
  const text = textLines(name, heading.x + heading.width / 2, top, ACTIVITY_CARD.line, {
    size: 13,
    weight: 700,
    fill: textColor(theme, lane, paint),
    anchor: 'middle',
  });
  const mark = paint?.marks.get(lane);
  const sign = mark && marked(mark, box, 0, theme, paint!);
  return {
    svg:
      `<g><rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="none" stroke="${theme.border}" stroke-width="1.5"/>` +
      `<path d="${inner}" stroke="${theme.border}" stroke-width="1.5"/>${text}${sign?.svg ?? ''}</g>`,
    box: sign?.box ?? box,
  };
}

function nodeShape(node: ActivityNode, box: Rect, theme: SvgTheme, paint?: Paint): Drawn {
  const { type } = node;
  const mark = paint?.marks.get(node);
  const muted = paint !== undefined && !mark;
  const color = muted ? undefined : node.color;
  const stroke = color ? accentColor(color, theme) : theme.border;
  const fill = color ? accentColor(color, theme) : textColor(theme, node, paint);
  const card = `fill="${theme.card}" stroke="${stroke}" stroke-width="1.5"`;
  const { x, y, width, height } = box;
  const rect = (radius: number, attributes: string) =>
    `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${radius}" ${attributes}/>`;
  const shape = (): string => {
    switch (type) {
      case 'initial':
      case 'final':
        return dot(box, fill, theme, type === 'final');
      case 'fork':
        return bar(box, fill);
      case 'decision':
        return `<path d="${diamond(box)}" ${card}/>`;
      case 'action':
        return rect(RADIUS, card) + actionName(node, box, theme, textColor(theme, node, paint));
    }
  };
  const gap = type === 'action' ? 0 : MARK_GAP;
  const around = {
    x: box.x - gap,
    y: box.y - gap,
    width: box.width + 2 * gap,
    height: box.height + 2 * gap,
  };
  const sign = mark && marked(mark, around, type === 'action' ? RADIUS : MARK_GAP, theme, paint!);
  return { svg: `<g>${shape()}${sign?.svg ?? ''}</g>`, box: sign?.box ?? box };
}

const actionName = (
  { name = '' }: ActivityNode,
  { x, y, width }: Rect,
  theme: SvgTheme,
  fill: string,
): string =>
  name
    .split('\n')
    .map((row, index) =>
      textElement(
        row,
        x + width / 2,
        y + ACTIVITY_CARD.paddingY + (index + 0.5) * ACTIVITY_CARD.line,
        { size: 13, weight: 700, anchor: 'middle', fill },
      ),
    )
    .join('');

const decisionName = (
  { text, x, box }: ActivityText,
  node: ActivityNode,
  theme: SvgTheme,
  paint?: Paint,
): Drawn => ({
  svg: `<g>${textLines(text, x, box.y, ACTIVITY_CARD.line, { size: 12, fill: textColor(theme, node, paint), anchor: 'middle' })}</g>`,
  box,
});

function flowLine(
  flow: ActivityFlow,
  points: readonly Point[],
  theme: SvgTheme,
  prefix: string,
  paint?: Paint,
): Drawn {
  const mark = paint?.marks.get(flow);
  const stroke = mark
    ? `stroke="${paint!.colors[mark]}" stroke-width="2"`
    : `stroke="${theme.muted}" stroke-width="1.5"${paint ? ` opacity="${FADED}"` : ''}`;
  const dash = mark === 'removed' ? ` stroke-dasharray="${REMOVED_DASH}"` : '';
  const markers = mark ? `${prefix}${mark}-` : prefix;
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return {
    svg: `<path d="${roundedPath(points, CORNER)}" fill="none" ${stroke}${dash}${markerAttribute('end', 'arrow', markers, NAMESPACE)}/>`,
    box: {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    },
  };
}
