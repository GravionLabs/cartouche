import {
  accentColor,
  alternativeText,
  annotationSentence,
  drawAnnotations,
  BADGE,
  badge,
  type Comparison,
  type Drawn,
  FADED,
  legend,
  MARK_COLORS,
  markerAttribute,
  MARKS,
  middle,
  outline,
  type Paint,
  REMOVED_DASH,
  num,
  roundedPath,
  svgDocument,
  type SvgTheme,
  textElement,
  THEMES,
  viewOf,
} from '@gravionlabs/cartouche-drawing';
import type { Point, Rect, SvgOptions } from '@gravionlabs/cartouche-format';
import { describeErDiagram } from './describe';
import { layoutErDiagram } from './layout';
import { CORNER, erMarkerDefs } from './markers';
import type { Entity, ErDiagram, Relationship } from './model';
import {
  drawErRelationships,
  type ErRelationshipDrawing,
  type RelationshipText,
} from './relations';
import { attributeParts, attributeRow, ENTITY_CARD, marksWidth, oneLine } from './size';

const RADIUS = 6;
const ACCENT = 3;

/**
 * The diagram as a standalone SVG in crow's foot notation, from `layoutErDiagram`. The same diagram
 * and options give the same text. A relationship to an entity that does not exist is left out.
 */
export function renderErDiagramSvg(diagram: ErDiagram, options: SvgOptions = {}): string {
  return drawErDiagram(diagram, options);
}

/**
 * {@link renderErDiagramSvg}, with a `comparison` for a diagram that holds two states: what it marks
 * stands out, the rest is muted, and a legend says what the marks mean.
 */
export function drawErDiagram(
  diagram: ErDiagram,
  options: SvgOptions,
  comparison?: Comparison<ErDiagram>,
): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutErDiagram(diagram);
  const paint: Paint | undefined = comparison && {
    marks: comparison.marks,
    colors: MARK_COLORS[options.theme ?? 'light'],
  };
  const { relationships, signs, texts } = drawErRelationships(diagram, layout);
  const marked = new Map(relationships.map(({ relationship: r }) => [r.id, paint?.marks.get(r)]));

  const { annotations } = layout;
  const { behind = [], front = [] } = annotations
    ? drawAnnotations(diagram.annotations ?? [], annotations, theme, paint)
    : {};

  const drawn = [
    ...behind,
    ...relationships.map(({ relationship, points }) =>
      relationshipLine(relationship, points, theme, prefix, paint),
    ),
    ...diagram.entities.map((e) => entityCard(e, layout.elements.get(e.id)!, theme, paint)),
    ...texts.map((text) =>
      label(text, paint && !marked.get(text.relationshipId) ? theme.muted : theme.text, theme),
    ),
    ...(paint ? relationshipBadges(relationships, texts, theme, paint) : []),
    ...front,
  ];
  let view = viewOf([...drawn.map(({ box }) => box), ...signs]);
  if (paint) {
    const key = legend(view, theme, paint.colors);
    drawn.push(key);
    view = viewOf([view, key.box]);
  }

  const alternative = alternativeText(diagram, describeErDiagram(comparison?.now ?? diagram));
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
      erMarkerDefs(prefix, { line: theme.muted, hollow: theme.background }),
      ...(paint
        ? MARKS.map((mark) =>
            erMarkerDefs(`${prefix}${mark}-`, {
              line: paint.colors[mark],
              hollow: theme.background,
            }),
          )
        : []),
    ].join('\n'),
    drawn.map(({ svg }) => svg),
  );
}

/** A badge for each marked relationship, beside its label or else in the middle of its line. */
function relationshipBadges(
  relationships: ErRelationshipDrawing['relationships'],
  texts: readonly RelationshipText[],
  theme: SvgTheme,
  { marks, colors }: Paint,
): Drawn[] {
  return relationships.flatMap(({ relationship, points }) => {
    const mark = marks.get(relationship);
    if (!mark) return [];
    const text = texts.find((t) => t.relationshipId === relationship.id);
    const { x, y } = text
      ? { x: text.box.x - BADGE, y: text.box.y + text.box.height / 2 }
      : middle(points);
    return [
      {
        svg: badge(mark, x, y, colors, theme),
        box: { x: x - BADGE, y: y - BADGE, width: 2 * BADGE, height: 2 * BADGE },
      },
    ];
  });
}

/** A card: an accent bar, the name, then the attributes of the key and the others, a line between. */
function entityCard(entity: Entity, box: Rect, theme: SvgTheme, paint?: Paint): Drawn {
  const mark = paint?.marks.get(entity);
  const muted = paint !== undefined && !mark;
  const { x, y, width, height } = box;
  const right = x + width;
  const { line, paddingX, paddingY } = ENTITY_CARD;
  const parts = [
    `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${RADIUS}" fill="${theme.card}" stroke="${theme.border}"/>`,
    // Along the top edge, following the rounded corners.
    `<path d="M${num(x)} ${num(y + RADIUS)}Q${num(x)} ${num(y)} ${num(x + RADIUS)} ${num(y)}H${num(right - RADIUS)}Q${num(right)} ${num(y)} ${num(right)} ${num(y + RADIUS)}V${num(y + ACCENT)}H${num(x)}Z" fill="${muted ? theme.border : accentColor(entity.color, theme)}"/>`,
    textElement(oneLine(entity.name), x + paddingX, y + paddingY + line / 2, {
      size: 13,
      weight: 700,
      fill: muted ? theme.muted : theme.text,
    }),
  ];
  if (mark) parts.push(outline(mark, box, RADIUS, paint!.colors));
  /** Drawn last, so that no line of the card runs over them. */
  const badges = mark ? [badge(mark, x, y, paint!.colors, theme)] : [];

  const marks = marksWidth(entity);
  let top = y + line + 2 * paddingY;
  for (const attributes of attributeParts(entity)) {
    parts.push(`<path d="M${num(x)} ${num(top)}H${num(right)}" stroke="${theme.border}"/>`);
    let middle = top + paddingY + line / 2;
    for (const attribute of attributes) {
      const row = attributeRow(attribute);
      const rowMark = paint?.marks.get(attribute);
      const fill = muted && !rowMark ? theme.muted : theme.text;
      if (rowMark) {
        const room = { x: x + 3, y: middle - line / 2 + 1, width: width - 6, height: line - 2 };
        parts.push(outline(rowMark, room, 3, paint!.colors));
        badges.push(badge(rowMark, x, middle, paint!.colors, theme));
      }
      if (row.marks) {
        parts.push(
          textElement(row.marks, x + paddingX, middle, {
            size: 11,
            weight: 600,
            fill: theme.muted,
          }),
        );
      }
      parts.push(textElement(row.name, x + paddingX + marks, middle, { size: 12, fill }));
      if (row.type) {
        parts.push(
          textElement(row.type, right - paddingX, middle, {
            size: 12,
            fill: theme.muted,
            anchor: 'end',
          }),
        );
      }
      middle += line;
    }
    top += attributes.length * line + 2 * paddingY;
  }
  return { svg: `<g>${parts.join('')}${badges.join('')}</g>`, box };
}

function relationshipLine(
  relationship: Relationship,
  points: readonly Point[],
  theme: SvgTheme,
  prefix: string,
  paint?: Paint,
): Drawn {
  const { cardinality, identifying } = relationship;
  const mark = paint?.marks.get(relationship);
  const stroke = mark
    ? `stroke="${paint!.colors[mark]}" stroke-width="2"`
    : `stroke="${theme.muted}" stroke-width="1.5"${paint ? ` opacity="${FADED}"` : ''}`;
  const dash = mark === 'removed' ? REMOVED_DASH : identifying ? '' : '6 4';
  const markers = mark ? `${prefix}${mark}-` : prefix;
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const left = xs.reduce((a, b) => Math.min(a, b));
  const top = ys.reduce((a, b) => Math.min(a, b));
  return {
    svg:
      `<path d="${roundedPath(points, CORNER)}" fill="none" ${stroke}` +
      `${dash ? ` stroke-dasharray="${dash}"` : ''}` +
      `${markerAttribute('start', `${cardinality.from}-start`, markers, 'er')}` +
      `${markerAttribute('end', `${cardinality.to}-end`, markers, 'er')}/>`,
    box: {
      x: left,
      y: top,
      width: xs.reduce((a, b) => Math.max(a, b)) - left,
      height: ys.reduce((a, b) => Math.max(a, b)) - top,
    },
  };
}

function label({ text, x, y, box }: RelationshipText, fill: string, theme: SvgTheme): Drawn {
  return {
    svg:
      `<g><rect x="${num(box.x)}" y="${num(box.y)}" width="${num(box.width)}" height="${num(box.height)}" rx="4" fill="${theme.background}"/>` +
      `${textElement(text, x, y, { size: 12, fill, anchor: 'middle' })}</g>`,
    box,
  };
}
