import {
  accentColor,
  alternativeText,
  dot,
  lineLabel,
  markerAttribute,
  markerDefs,
  num,
  OPEN_ARROW,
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
import { type ActivityText, CORNER, drawActivityFlows } from './flows';
import type { ActivityLaneBand } from './lanes';
import { layoutActivityDiagram } from './layout';
import type { ActivityDiagram, ActivityNode } from './model';
import { ACTIVITY_CARD } from './size';

const RADIUS = 12;
const NAMESPACE = 'activity';

interface Drawn {
  readonly svg: string;
  readonly box: Rect;
}

/**
 * The diagram as a standalone SVG, from `layoutActivityDiagram`. The same diagram and options give
 * the same text. A flow from or to a node that does not exist is left out.
 */
export function renderActivityDiagramSvg(
  diagram: ActivityDiagram,
  options: SvgOptions = {},
): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutActivityDiagram(diagram);
  const { flows, names, guards } = drawActivityFlows(diagram, layout);

  const drawn: Drawn[] = [
    ...(layout.lanes ?? []).map((band) => laneShape(band, theme)),
    ...flows.map(({ points }) => flowLine(points, theme, prefix)),
    ...diagram.nodes.map((node) => nodeShape(node, layout.elements.get(node.id)!, theme)),
    ...names.map((name) => decisionName(name, theme)),
    ...guards.map(({ text, x, box }) => ({
      svg: lineLabel(text, x, box, ACTIVITY_CARD.line, theme),
      box,
    })),
  ];

  return svgDocument(
    {
      name: diagram.name,
      alternative: alternativeText(diagram, describeActivityPicture(diagram)),
      idPrefix: prefix,
    },
    viewOf(drawn.map(({ box }) => box)),
    theme,
    markerDefs({ arrow: OPEN_ARROW }, prefix, { line: theme.muted, hollow: theme.card }, NAMESPACE),
    drawn.map(({ svg }) => svg),
  );
}

/** The border of a lane, with the line under its name and the name. */
function laneShape({ name, heading, ...box }: ActivityLaneBand, theme: SvgTheme): Drawn {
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
    fill: theme.text,
    anchor: 'middle',
  });
  return {
    svg:
      `<g><rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="none" stroke="${theme.border}" stroke-width="1.5"/>` +
      `<path d="${inner}" stroke="${theme.border}" stroke-width="1.5"/>${text}</g>`,
    box,
  };
}

function nodeShape(node: ActivityNode, box: Rect, theme: SvgTheme): Drawn {
  const { type, color } = node;
  const stroke = color ? accentColor(color, theme) : theme.border;
  const fill = color ? accentColor(color, theme) : theme.text;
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
        return rect(2, `fill="${fill}"`);
      case 'decision': {
        const [cx, cy] = [num(x + width / 2), num(y + height / 2)];
        return `<path d="M${cx} ${num(y)}L${num(x + width)} ${cy}L${cx} ${num(y + height)}L${num(x)} ${cy}Z" ${card}/>`;
      }
      case 'action':
        return rect(RADIUS, card) + actionName(node, box, theme);
    }
  };
  return { svg: `<g>${shape()}</g>`, box };
}

const actionName = ({ name = '' }: ActivityNode, { x, y, width }: Rect, theme: SvgTheme): string =>
  name
    .split('\n')
    .map((row, index) =>
      textElement(
        row,
        x + width / 2,
        y + ACTIVITY_CARD.paddingY + (index + 0.5) * ACTIVITY_CARD.line,
        { size: 13, weight: 700, anchor: 'middle', fill: theme.text },
      ),
    )
    .join('');

const decisionName = ({ text, x, box }: ActivityText, theme: SvgTheme): Drawn => ({
  svg: `<g>${textLines(text, x, box.y, ACTIVITY_CARD.line, { size: 12, fill: theme.text, anchor: 'middle' })}</g>`,
  box,
});

function flowLine(points: readonly Point[], theme: SvgTheme, prefix: string): Drawn {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return {
    svg: `<path d="${roundedPath(points, CORNER)}" fill="none" stroke="${theme.muted}" stroke-width="1.5"${markerAttribute('end', 'arrow', prefix, NAMESPACE)}/>`,
    box: {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    },
  };
}
