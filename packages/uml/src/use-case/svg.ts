import {
  accentColor,
  ACTOR_FIGURE,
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
  type Paint,
  REMOVED_DASH,
  roundedPath,
  svgDocument,
  type SvgTheme,
  textElement,
  textLines,
  textSize,
  THEMES,
  viewOf,
  lineBadges,
  marked,
  textColor,
} from '@gravionlabs/cartouche-drawing';
import type { Point, Rect, SvgOptions } from '@gravionlabs/cartouche-format';
import { describeUseCaseDiagram } from './describe';
import { layoutUseCaseDiagram } from './layout';
import { USE_CASE_MARKERS } from './markers';
import type { UseCaseDiagram, UseCaseElement, UseCaseRelation } from './model';
import { drawUseCaseRelations, type UseCaseText } from './relations';
import { actorFigure, actorTexts, USE_CASE_CARD, useCaseLines } from './size';
import { inSystems } from './systems';

const RADIUS = 6;
/** The radius of the corners of a loop. */
const CORNER = 8;
const NAMESPACE = 'use-case';
/** How far the border of a mark stands off an ellipse and a figure. */
const MARK_GAP = 3;

/**
 * The diagram as a standalone SVG, from `layoutUseCaseDiagram`. The same diagram and options give
 * the same text. A relation from or to an element that does not exist is left out.
 */
export function renderUseCaseDiagramSvg(diagram: UseCaseDiagram, options: SvgOptions = {}): string {
  return drawUseCaseDiagram(diagram, options);
}

/**
 * {@link renderUseCaseDiagramSvg}, with a `comparison` for a diagram that holds two states: what it
 * marks stands out, the rest is muted, and a legend says what the marks mean.
 */
export function drawUseCaseDiagram(
  diagram: UseCaseDiagram,
  options: SvgOptions,
  comparison?: Comparison<UseCaseDiagram>,
): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutUseCaseDiagram(diagram);
  const rect = (id: string) => layout.elements.get(id)!;
  const elements = inSystems(diagram.elements);
  const holders = new Set(elements.map(({ parent }) => parent));
  const { relations, texts } = drawUseCaseRelations(diagram, layout);
  const paint: Paint | undefined = comparison && {
    marks: comparison.marks,
    colors: MARK_COLORS[options.theme ?? 'light'],
  };
  const drawnRelations = new Map(relations.map(({ relation }) => [relation.id, relation]));

  // The systems first, then the lines, so that what a line passes is on top.
  const { annotations } = layout;
  const { behind = [], front = [] } = annotations
    ? drawAnnotations(diagram.annotations ?? [], annotations, theme, paint)
    : {};

  const drawn: Drawn[] = [
    ...behind,
    ...elements
      .filter(({ type }) => type === 'system')
      .map((element) => system(element, rect(element.id), theme, holders.has(element.id), paint)),
    ...relations.map(({ relation, points }) =>
      relationLine(relation, points, theme, prefix, paint),
    ),
    ...elements
      .filter(({ type }) => type !== 'system')
      .map((element) =>
        element.type === 'actor'
          ? actor(element, rect(element.id), theme, paint)
          : useCase(element, rect(element.id), theme, paint),
      ),
    ...texts.map((text) => label(text, theme, drawnRelations.get(text.relationId)!, paint)),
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

  const alternative = alternativeText(diagram, describeUseCaseDiagram(comparison?.now ?? diagram));
  const defs = (idPrefix: string, line: string) =>
    markerDefs(USE_CASE_MARKERS, idPrefix, { line, hollow: theme.background }, NAMESPACE);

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

/** The color of the element, which what a comparison does not mark loses. */
const stroke = (
  element: UseCaseElement,
  fallback: string,
  theme: SvgTheme,
  paint?: Paint,
): string =>
  element.color && !(paint && !paint.marks.get(element))
    ? accentColor(element.color, theme)
    : fallback;

/** The element with the border of its mark, when it has one. */
function withMark(
  element: UseCaseElement,
  svg: string,
  box: Rect,
  gap: number,
  theme: SvgTheme,
  paint?: Paint,
): Drawn {
  const mark = paint?.marks.get(element);
  if (!mark) return { svg: `<g>${svg}</g>`, box };
  const around = {
    x: box.x - gap,
    y: box.y - gap,
    width: box.width + 2 * gap,
    height: box.height + 2 * gap,
  };
  const sign = marked(mark, around, RADIUS, theme, paint!);
  return { svg: `<g>${svg}${sign.svg}</g>`, box: sign.box };
}

/** A frame with the name at the top. */
function system(
  element: UseCaseElement,
  box: Rect,
  theme: SvgTheme,
  holds: boolean,
  paint?: Paint,
): Drawn {
  const { line, paddingY } = USE_CASE_CARD;
  const { x, y, width, height } = box;
  const fill = holds
    ? `fill="${theme.muted}" fill-opacity="0.06"`
    : `fill="${theme.card}" fill-opacity="1"`;
  const frame = `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${RADIUS}" ${fill} stroke="${stroke(element, theme.border, theme, paint)}" stroke-width="1.5"/>`;
  const name = textLines(element.name, x + width / 2, y + paddingY, line, {
    size: 13,
    weight: 700,
    fill: textColor(theme, element, paint),
    anchor: 'middle',
  });
  return withMark(element, frame + name, box, 0, theme, paint);
}

/** An ellipse with the name in its middle. */
function useCase(element: UseCaseElement, box: Rect, theme: SvgTheme, paint?: Paint): Drawn {
  const { line } = USE_CASE_CARD;
  const { x, y, width, height } = box;
  const lines = useCaseLines(element.name);
  const ellipse = `<ellipse cx="${num(x + width / 2)}" cy="${num(y + height / 2)}" rx="${num(width / 2)}" ry="${num(height / 2)}" fill="${theme.card}" stroke="${stroke(element, theme.muted, theme, paint)}" stroke-width="1.5"/>`;
  const name = textLines(
    lines.join('\n'),
    x + width / 2,
    y + (height - lines.length * line) / 2,
    line,
    { size: 13, fill: textColor(theme, element, paint), anchor: 'middle' },
  );
  return withMark(element, ellipse + name, box, MARK_GAP, theme, paint);
}

/**
 * A stick figure with «stereotype» and name below. The rows are on the background, so that a line
 * that leaves the figure downwards does not run through them.
 */
function actor(element: UseCaseElement, box: Rect, theme: SvgTheme, paint?: Paint): Drawn {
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
        fill: isName ? textColor(theme, element, paint) : theme.muted,
      })
    );
  });
  // The stroke is scaled with the figure.
  const path = `<path transform="translate(${num(center)} ${num(room.y + room.height / 2)}) scale(${figure.scale})" d="${ACTOR_FIGURE}" fill="none" stroke="${stroke(element, theme.muted, theme, paint)}" stroke-width="${1.5 / figure.scale}"/>`;
  return withMark(element, path + rows.join(''), box, MARK_GAP, theme, paint);
}

function relationLine(
  relation: UseCaseRelation,
  points: readonly Point[],
  theme: SvgTheme,
  prefix: string,
  paint?: Paint,
): Drawn {
  const { kind } = relation;
  const mark = paint?.marks.get(relation);
  const line = mark
    ? `stroke="${paint!.colors[mark]}" stroke-width="2"`
    : `stroke="${theme.muted}" stroke-width="1.5"${paint ? ` opacity="${FADED}"` : ''}`;
  const dashed = kind === 'include' || kind === 'extend';
  // What was removed is dashed, more closely than «include» and «extend» are anyway.
  const dash = mark === 'removed' ? REMOVED_DASH : dashed ? '6 4' : undefined;
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const markers = mark ? `${prefix}${mark}-` : prefix;
  const marker = (name: 'arrow' | 'triangle') => markerAttribute('end', name, markers, NAMESPACE);
  const look =
    (dash ? ` stroke-dasharray="${dash}"` : '') +
    (dashed ? marker('arrow') : kind === 'generalization' ? marker('triangle') : '');
  // A loop has level and upright pieces, whose corners are rounded; else the line is straight.
  const path =
    points.length > 2
      ? roundedPath(points, CORNER)
      : `M${num(points[0]!.x)} ${num(points[0]!.y)} L${num(points[1]!.x)} ${num(points[1]!.y)}`;
  return {
    svg: `<path d="${path}" fill="none" ${line}${look}/>`,
    box: {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    },
  };
}

function label(
  { text, x, box }: UseCaseText,
  theme: SvgTheme,
  relation: UseCaseRelation,
  paint?: Paint,
): Drawn {
  const color = textColor(theme, relation, paint);
  return { svg: lineLabel(text, x, box, USE_CASE_CARD.line, theme, color), box };
}
