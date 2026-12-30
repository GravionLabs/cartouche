import {
  accentColor,
  alternativeText,
  annotationSentence,
  drawAnnotations,
  type Comparison,
  type Drawn,
  FADED,
  legend,
  lineLabel,
  markerAttribute,
  markerDefs,
  MARK_COLORS,
  MARKS,
  num,
  OPEN_ARROW,
  type Paint,
  REMOVED_DASH,
  roundedPath,
  svgDocument,
  textElement,
  type SvgTheme,
  THEMES,
  viewOf,
  lineBadges,
  marked,
  textColor,
} from '@gravionlabs/cartouche-drawing';
import {
  ancestorsOf,
  nestingOf,
  type Point,
  type Rect,
  type SvgOptions,
} from '@gravionlabs/cartouche-format';
import { describeDeploymentDiagram } from './describe';
import { layoutDeploymentDiagram } from './layout';
import type { DeploymentDiagram, DeploymentElement, DeploymentRelation } from './model';
import { CORNER, type DeploymentText, drawDeploymentRelations } from './relations';
import { DEPLOYMENT_CARD, deploymentSize, deploymentTexts } from './size';

const RADIUS = 6;
const NAMESPACE = 'deployment';

/**
 * The diagram as a standalone SVG, from `layoutDeploymentDiagram`. The same diagram and options give
 * the same text. A relation from or to an element that does not exist is left out.
 */
export function renderDeploymentDiagramSvg(
  diagram: DeploymentDiagram,
  options: SvgOptions = {},
): string {
  return drawDeploymentDiagram(diagram, options);
}

/**
 * {@link renderDeploymentDiagramSvg}, with a `comparison` for a diagram that holds two states: what it
 * marks stands out, the rest is muted, and a legend says what the marks mean.
 */
export function drawDeploymentDiagram(
  diagram: DeploymentDiagram,
  options: SvgOptions,
  comparison?: Comparison<DeploymentDiagram>,
): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutDeploymentDiagram(diagram);
  const rect = (id: string) => layout.elements.get(id)!;
  const nesting = nestingOf(diagram.elements);
  const { relations, texts } = drawDeploymentRelations(diagram, layout);

  const paint: Paint | undefined = comparison && {
    marks: comparison.marks,
    colors: MARK_COLORS[options.theme ?? 'light'],
  };

  // The outer elements first, so that what lies in them is on top.
  const holders = diagram.elements
    .filter(({ id }) => nesting.childrenOf.has(id))
    .map((element) => ({ element, depth: ancestorsOf(nesting, element.id).length }))
    .sort((a, b) => a.depth - b.depth)
    .map(({ element }) => element);
  const { annotations } = layout;
  const { behind = [], front = [] } = annotations
    ? drawAnnotations(diagram.annotations ?? [], annotations, theme, paint)
    : {};

  const drawn: Drawn[] = [
    ...behind,
    ...holders.map((element) => shape(element, rect(element.id), theme, true, paint)),
    ...relations.map(({ relation, points }) =>
      relationLine(relation, points, theme, prefix, paint),
    ),
    ...diagram.elements
      .filter(({ id }) => !nesting.childrenOf.has(id))
      .map((element) => shape(element, rect(element.id), theme, false, paint)),
    ...texts.map((text) => {
      const { relation } = relations.find((r) => r.relation.id === text.relationId)!;
      return label(text, theme, relation, paint);
    }),
    ...(paint
      ? lineBadges(
          relations.map(({ relation, points }) => ({
            link: relation,
            points,
            label: texts.find(({ relationId }) => relationId === relation.id)?.box,
          })),
          theme,
          paint,
        )
      : []),
    ...front,
  ];
  let view = viewOf(drawn.map(({ box }) => box));
  if (paint) {
    const key = legend(view, theme, paint.colors);
    drawn.push(key);
    view = viewOf([view, key.box]);
  }

  const alternative = alternativeText(
    diagram,
    describeDeploymentDiagram(comparison?.now ?? diagram),
  );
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

/** The color of an element; what a comparison does not mark has none. */
const colorOf = (element: DeploymentElement, paint?: Paint): DeploymentElement['color'] =>
  paint && !paint.marks.get(element) ? undefined : element.color;

const stroke = (element: DeploymentElement, theme: SvgTheme, paint?: Paint): string => {
  const color = colorOf(element, paint);
  return color ? accentColor(color, theme) : theme.border;
};

/** A node as a box seen from above and from the right: its top, its right side and its front. */
function solid(
  element: DeploymentElement,
  box: Rect,
  theme: SvgTheme,
  holds: boolean,
  paint?: Paint,
): string {
  const { depth } = DEPLOYMENT_CARD;
  const { x, y, width, height } = box;
  const [left, front, top, side] = [num(x), num(y + depth), num(y), num(x + width)];
  const [back, edge, low] = [num(x + depth), num(x + width - depth), num(y + height)];
  const look = `stroke="${stroke(element, theme, paint)}" stroke-width="1.5" stroke-linejoin="round"`;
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
function card(
  element: DeploymentElement,
  box: Rect,
  theme: SvgTheme,
  holds: boolean,
  paint?: Paint,
): string {
  const { paddingX, paddingY } = DEPLOYMENT_CARD;
  const { x, y, width, height } = box;
  const fill = holds ? `fill="${theme.muted}" fill-opacity="0.06"` : `fill="${theme.card}"`;
  const own = colorOf(element, paint);
  const color = own ? accentColor(own, theme) : theme.muted;
  const left = x + width - paddingX - 10;
  const top = y + paddingY;
  return (
    `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${RADIUS}" ${fill} stroke="${stroke(element, theme, paint)}" stroke-width="1.5"/>` +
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
  paint?: Paint,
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
      fill: isName ? textColor(theme, element, paint) : theme.muted,
    });
  });
}

/** An element, with the border of its mark; one with others inside has a line below its heading. */
function shape(
  element: DeploymentElement,
  box: Rect,
  theme: SvgTheme,
  holds: boolean,
  paint?: Paint,
): Drawn {
  const node = element.type === 'node';
  const parts = [
    node ? solid(element, box, theme, holds, paint) : card(element, box, theme, holds, paint),
    ...heading(element, box, theme, holds, paint),
  ];
  if (holds) {
    const line = box.y + deploymentSize(element, true).height;
    const end = box.x + box.width - (node ? DEPLOYMENT_CARD.depth : 0);
    parts.push(
      `<path d="M${num(box.x)} ${num(line)}H${num(end)}" stroke="${stroke(element, theme, paint)}"/>`,
    );
  }
  const mark = paint?.marks.get(element);
  const sign = mark && marked(mark, box, RADIUS, theme, paint!);
  return { svg: `<g>${parts.join('')}${sign?.svg ?? ''}</g>`, box: sign?.box ?? box };
}

function relationLine(
  relation: DeploymentRelation,
  points: readonly Point[],
  theme: SvgTheme,
  prefix: string,
  paint?: Paint,
): Drawn {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const mark = paint?.marks.get(relation);
  const line = mark
    ? `stroke="${paint!.colors[mark]}" stroke-width="2"`
    : `stroke="${theme.muted}" stroke-width="1.5"${paint ? ` opacity="${FADED}"` : ''}`;
  const depends = relation.kind === 'depends-on';
  // What was removed has its own dashes, also a dependency.
  const dashes = mark === 'removed' ? REMOVED_DASH : depends ? '6 4' : undefined;
  const dash = dashes ? ` stroke-dasharray="${dashes}"` : '';
  const markers = mark ? `${prefix}${mark}-` : prefix;
  const arrow = depends ? markerAttribute('end', 'arrow', markers, NAMESPACE) : '';
  return {
    svg: `<path d="${roundedPath(points, CORNER)}" fill="none" ${line}${dash}${arrow}/>`,
    box: {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    },
  };
}

function label(
  { text, x, box }: DeploymentText,
  theme: SvgTheme,
  relation: DeploymentRelation,
  paint?: Paint,
): Drawn {
  const color = textColor(theme, relation, paint);
  return { svg: lineLabel(text, x, box, DEPLOYMENT_CARD.line, theme, color), box };
}
