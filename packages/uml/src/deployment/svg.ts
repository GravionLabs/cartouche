import {
  accentColor,
  alternativeText,
  lineLabel,
  markerAttribute,
  markerDefs,
  num,
  OPEN_ARROW,
  roundedPath,
  svgDocument,
  textElement,
  type SvgTheme,
  THEMES,
  viewOf,
} from '@gravionlabs/cartouche-drawing';
import type { Point, Rect, SvgOptions } from '@gravionlabs/cartouche-format';
import { ancestorsOf, nestingOf } from '../nested/nesting';
import { describeDeploymentDiagram } from './describe';
import { layoutDeploymentDiagram } from './layout';
import type { DeploymentDiagram, DeploymentElement, DeploymentRelation } from './model';
import { CORNER, type DeploymentText, drawDeploymentRelations } from './relations';
import { DEPLOYMENT_CARD, deploymentSize, deploymentTexts } from './size';

const RADIUS = 6;
const NAMESPACE = 'deployment';

interface Drawn {
  readonly svg: string;
  readonly box: Rect;
}

/**
 * The diagram as a standalone SVG, from `layoutDeploymentDiagram`. The same diagram and options give
 * the same text. A relation from or to an element that does not exist is left out.
 */
export function renderDeploymentDiagramSvg(
  diagram: DeploymentDiagram,
  options: SvgOptions = {},
): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutDeploymentDiagram(diagram);
  const rect = (id: string) => layout.elements.get(id)!;
  const nesting = nestingOf(diagram.elements);
  const { relations, texts } = drawDeploymentRelations(diagram, layout);

  // The outer elements first, so that what lies in them is on top.
  const holders = diagram.elements
    .filter(({ id }) => nesting.childrenOf.has(id))
    .map((element) => ({ element, depth: ancestorsOf(nesting, element.id).length }))
    .sort((a, b) => a.depth - b.depth)
    .map(({ element }) => element);
  const drawn: Drawn[] = [
    ...holders.map((element) => shape(element, rect(element.id), theme, true)),
    ...relations.map(({ relation, points }) => relationLine(relation, points, theme, prefix)),
    ...diagram.elements
      .filter(({ id }) => !nesting.childrenOf.has(id))
      .map((element) => shape(element, rect(element.id), theme, false)),
    ...texts.map((text) => label(text, theme)),
  ];

  return svgDocument(
    {
      name: diagram.name,
      alternative: alternativeText(diagram, describeDeploymentDiagram(diagram)),
      idPrefix: prefix,
    },
    viewOf(drawn.map(({ box }) => box)),
    theme,
    markerDefs({ arrow: OPEN_ARROW }, prefix, { line: theme.muted, hollow: theme.card }, NAMESPACE),
    drawn.map(({ svg }) => svg),
  );
}

const stroke = ({ color }: DeploymentElement, theme: SvgTheme): string =>
  color ? accentColor(color, theme) : theme.border;

/** A node as a box seen from above and from the right: its top, its right side and its front. */
function solid(element: DeploymentElement, box: Rect, theme: SvgTheme, holds: boolean): string {
  const { depth } = DEPLOYMENT_CARD;
  const { x, y, width, height } = box;
  const [left, front, top, side] = [num(x), num(y + depth), num(y), num(x + width)];
  const [back, edge, low] = [num(x + depth), num(x + width - depth), num(y + height)];
  const look = `stroke="${stroke(element, theme)}" stroke-width="1.5" stroke-linejoin="round"`;
  const face = holds ? `fill="${theme.muted}" fill-opacity="0.06"` : `fill="${theme.card}"`;
  const flank = `fill="${theme.muted}" fill-opacity="0.18"`;
  // The card below the flanks, so that no line or other box shows through them.
  const ground = holds
    ? ''
    : `<path d="M${left} ${front}L${back} ${top}H${side}V${num(y + height - depth)}L${edge} ${low}H${left}Z" fill="${theme.card}"/>`;
  return (
    ground +
    `<path d="M${left} ${front}L${back} ${top}H${side}L${edge} ${front}Z" ${flank} ${look}/>` +
    `<path d="M${edge} ${front}L${side} ${top}V${num(y + height - depth)}L${edge} ${low}Z" ${flank} ${look}/>` +
    `<path d="M${left} ${front}H${edge}V${low}H${left}Z" ${face} ${look}/>`
  );
}

/** A card with the symbol of a document: a sheet with a folded corner. */
function card(element: DeploymentElement, box: Rect, theme: SvgTheme, holds: boolean): string {
  const { paddingX, paddingY } = DEPLOYMENT_CARD;
  const { x, y, width, height } = box;
  const fill = holds ? `fill="${theme.muted}" fill-opacity="0.06"` : `fill="${theme.card}"`;
  const color = element.color ? accentColor(element.color, theme) : theme.muted;
  const left = x + width - paddingX - 10;
  const top = y + paddingY;
  return (
    `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${RADIUS}" ${fill} stroke="${stroke(element, theme)}" stroke-width="1.5"/>` +
    `<path d="M${num(left)} ${num(top)}h6l4 4v9h-10zM${num(left + 6)} ${num(top)}v4h4" fill="${theme.card}" stroke="${color}"/>`
  );
}

/**
 * «stereotype» and name, in the middle of an element without others inside and at the left of the
 * heading of one with them.
 */
function heading(
  element: DeploymentElement,
  { x, y, width, height }: Rect,
  theme: SvgTheme,
  holds: boolean,
): string[] {
  const { line, paddingX, paddingY, iconRoom, depth } = DEPLOYMENT_CARD;
  const texts = deploymentTexts(element);
  const rows = [...texts.stereotype, ...texts.name];
  const node = element.type === 'node';
  const middle = x + (width - (node ? depth : iconRoom)) / 2;
  const below = y + (node ? depth : 0);
  // In the middle of the height too, where a box is higher than its rows.
  const top = holds ? below + paddingY : (below + y + height - rows.length * line) / 2;
  return rows.map((row, index) => {
    const isName = index >= texts.stereotype.length;
    return textElement(row, holds ? x + paddingX : middle, top + (index + 0.5) * line, {
      size: isName ? 13 : 11,
      ...(isName ? { weight: 700 } : {}),
      ...(holds ? {} : { anchor: 'middle' as const }),
      fill: isName ? theme.text : theme.muted,
    });
  });
}

/** An element; one with others inside has a line below its heading. */
function shape(element: DeploymentElement, box: Rect, theme: SvgTheme, holds: boolean): Drawn {
  const node = element.type === 'node';
  const parts = [
    node ? solid(element, box, theme, holds) : card(element, box, theme, holds),
    ...heading(element, box, theme, holds),
  ];
  if (holds) {
    const line = box.y + deploymentSize(element, true).height;
    const end = box.x + box.width - (node ? DEPLOYMENT_CARD.depth : 0);
    parts.push(
      `<path d="M${num(box.x)} ${num(line)}H${num(end)}" stroke="${stroke(element, theme)}"/>`,
    );
  }
  return { svg: `<g>${parts.join('')}</g>`, box };
}

function relationLine(
  { kind }: DeploymentRelation,
  points: readonly Point[],
  theme: SvgTheme,
  prefix: string,
): Drawn {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const dependency =
    kind === 'depends-on'
      ? ` stroke-dasharray="6 4"${markerAttribute('end', 'arrow', prefix, NAMESPACE)}`
      : '';
  return {
    svg: `<path d="${roundedPath(points, CORNER)}" fill="none" stroke="${theme.muted}" stroke-width="1.5"${dependency}/>`,
    box: {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    },
  };
}

function label({ text, x, box }: DeploymentText, theme: SvgTheme): Drawn {
  return { svg: lineLabel(text, x, box, DEPLOYMENT_CARD.line, theme), box };
}
