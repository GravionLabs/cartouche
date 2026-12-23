import {
  accentColor,
  ACTOR_FIGURE,
  alternativeText,
  lineLabel,
  markerAttribute,
  markerDefs,
  num,
  OPEN_ARROW,
  roundedPath,
  svgDocument,
  type SvgTheme,
  textElement,
  textLines,
  textSize,
  THEMES,
  viewOf,
} from '@gravionlabs/cartouche-drawing';
import type { Point, Rect, SvgOptions } from '@gravionlabs/cartouche-format';
import { CLASS_MARKERS } from '../class/markers';
import { describeUseCaseDiagram } from './describe';
import { layoutUseCaseDiagram } from './layout';
import type { UseCaseDiagram, UseCaseElement, UseCaseRelation } from './model';
import { drawUseCaseRelations, type UseCaseText } from './relations';
import { actorFigure, actorTexts, USE_CASE_CARD, useCaseLines } from './size';
import { inSystems } from './systems';

const RADIUS = 6;
/** The radius of the corners of a loop. */
const CORNER = 8;
const NAMESPACE = 'use-case';

interface Drawn {
  readonly svg: string;
  readonly box: Rect;
}

/**
 * The diagram as a standalone SVG, from `layoutUseCaseDiagram`. The same diagram and options give
 * the same text. A relation from or to an element that does not exist is left out.
 */
export function renderUseCaseDiagramSvg(diagram: UseCaseDiagram, options: SvgOptions = {}): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutUseCaseDiagram(diagram);
  const rect = (id: string) => layout.elements.get(id)!;
  const elements = inSystems(diagram.elements);
  const holders = new Set(elements.map(({ parent }) => parent));
  const { relations, texts } = drawUseCaseRelations(diagram, layout);

  // The systems first, then the lines, so that what a line passes is on top.
  const drawn: Drawn[] = [
    ...elements
      .filter(({ type }) => type === 'system')
      .map((element) => system(element, rect(element.id), theme, holders.has(element.id))),
    ...relations.map(({ relation, points }) => relationLine(relation, points, theme, prefix)),
    ...elements
      .filter(({ type }) => type !== 'system')
      .map((element) =>
        element.type === 'actor'
          ? actor(element, rect(element.id), theme)
          : useCase(element, rect(element.id), theme),
      ),
    ...texts.map((text) => label(text, theme)),
  ];

  return svgDocument(
    {
      name: diagram.name,
      alternative: alternativeText(diagram, describeUseCaseDiagram(diagram)),
      idPrefix: prefix,
    },
    viewOf(drawn.map(({ box }) => box)),
    theme,
    markerDefs(
      { arrow: OPEN_ARROW, triangle: CLASS_MARKERS.triangle },
      prefix,
      { line: theme.muted, hollow: theme.background },
      NAMESPACE,
    ),
    drawn.map(({ svg }) => svg),
  );
}

const stroke = ({ color }: UseCaseElement, fallback: string, theme: SvgTheme): string =>
  color ? accentColor(color, theme) : fallback;

/** A frame with the name at the top. */
function system(element: UseCaseElement, box: Rect, theme: SvgTheme, holds: boolean): Drawn {
  const { line, paddingY } = USE_CASE_CARD;
  const { x, y, width, height } = box;
  const fill = holds
    ? `fill="${theme.muted}" fill-opacity="0.06"`
    : `fill="${theme.card}" fill-opacity="1"`;
  const frame = `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${RADIUS}" ${fill} stroke="${stroke(element, theme.border, theme)}" stroke-width="1.5"/>`;
  const name = textLines(element.name, x + width / 2, y + paddingY, line, {
    size: 13,
    weight: 700,
    fill: theme.text,
    anchor: 'middle',
  });
  return { svg: `<g>${frame}${name}</g>`, box };
}

/** An ellipse with the name in its middle. */
function useCase(element: UseCaseElement, box: Rect, theme: SvgTheme): Drawn {
  const { line } = USE_CASE_CARD;
  const { x, y, width, height } = box;
  const lines = useCaseLines(element.name);
  const ellipse = `<ellipse cx="${num(x + width / 2)}" cy="${num(y + height / 2)}" rx="${num(width / 2)}" ry="${num(height / 2)}" fill="${theme.card}" stroke="${stroke(element, theme.muted, theme)}" stroke-width="1.5"/>`;
  const name = textLines(
    lines.join('\n'),
    x + width / 2,
    y + (height - lines.length * line) / 2,
    line,
    { size: 13, fill: theme.text, anchor: 'middle' },
  );
  return { svg: `<g>${ellipse}${name}</g>`, box };
}

/**
 * A stick figure with «stereotype» and name below. The rows are on the background, so that a line
 * that leaves the figure downwards does not run through them.
 */
function actor(element: UseCaseElement, box: Rect, theme: SvgTheme): Drawn {
  const { line, figure } = USE_CASE_CARD;
  const room = actorFigure(box);
  const center = box.x + box.width / 2;
  const top = room.y + room.height;
  const texts = actorTexts(element);
  const rows = [...texts.stereotype, ...texts.name].map((row, index) => {
    const isName = index >= texts.stereotype.length;
    const { width } = textSize(row);
    const y = top + index * line;
    return (
      `<rect x="${num(center - width / 2)}" y="${num(y)}" width="${num(width)}" height="${line}" fill="${theme.background}"/>` +
      textElement(row, center, y + line / 2, {
        size: isName ? 13 : 11,
        ...(isName ? { weight: 700 } : {}),
        anchor: 'middle',
        fill: isName ? theme.text : theme.muted,
      })
    );
  });
  // The stroke is scaled with the figure.
  const path = `<path transform="translate(${num(center)} ${num(room.y + room.height / 2)}) scale(${figure.scale})" d="${ACTOR_FIGURE}" fill="none" stroke="${stroke(element, theme.muted, theme)}" stroke-width="${1.5 / figure.scale}"/>`;
  return { svg: `<g>${path}${rows.join('')}</g>`, box };
}

function relationLine(
  { kind }: UseCaseRelation,
  points: readonly Point[],
  theme: SvgTheme,
  prefix: string,
): Drawn {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const marker = (name: 'arrow' | 'triangle') => markerAttribute('end', name, prefix, NAMESPACE);
  const look =
    kind === 'include' || kind === 'extend'
      ? ` stroke-dasharray="6 4"${marker('arrow')}`
      : kind === 'generalization'
        ? marker('triangle')
        : '';
  // A loop has level and upright pieces, whose corners are rounded; else the line is straight.
  const path =
    points.length > 2
      ? roundedPath(points, CORNER)
      : `M${num(points[0]!.x)} ${num(points[0]!.y)} L${num(points[1]!.x)} ${num(points[1]!.y)}`;
  return {
    svg: `<path d="${path}" fill="none" stroke="${theme.muted}" stroke-width="1.5"${look}/>`,
    box: {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    },
  };
}

function label({ text, x, box }: UseCaseText, theme: SvgTheme): Drawn {
  return { svg: lineLabel(text, x, box, USE_CASE_CARD.line, theme), box };
}
