import {
  alternativeText,
  annotationSentence,
  drawAnnotations,
  num,
  roundedPath,
  textElement,
  textLines,
  type TextStyle,
  svgDocument,
  markerAttribute,
  type SvgTheme,
  THEMES,
  textSize,
  accentColor,
  cut,
  viewOf,
  BADGE,
  badge,
  type Comparison,
  type Drawn,
  FADED,
  legend,
  type Mark,
  MARK_COLORS,
  MARKS,
  middle,
  outline,
  type Paint,
  REMOVED_DASH,
} from '@gravionlabs/cartouche-drawing';
import type { Point, Rect, SvgOptions } from '@gravionlabs/cartouche-format';
import { describeClassDiagram } from './describe';
import { layoutClassDiagram, outerPackagesFirst } from './layout';
import { classMarkerDefs, classRelationStyle } from './markers';
import type { Class, ClassDiagram, Package, Relation } from './model';
import {
  type ClassRelationDrawing,
  CORNER,
  drawClassRelations,
  type RelationText,
} from './relations';
import { CARD, classCompartments } from './size';

const RADIUS = 6;
const ACCENT = 3;

/**
 * The diagram as a standalone SVG, from `layoutClassDiagram`. The same diagram and options give the
 * same text. A relation to a class that does not exist is left out.
 */
export function renderClassDiagramSvg(diagram: ClassDiagram, options: SvgOptions = {}): string {
  return drawClassDiagram(diagram, options);
}

/**
 * {@link renderClassDiagramSvg}, with a `comparison` for a diagram that holds two states: what it
 * marks stands out, the rest is muted, and a legend says what the marks mean.
 */
export function drawClassDiagram(
  diagram: ClassDiagram,
  options: SvgOptions,
  comparison?: Comparison<ClassDiagram>,
): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutClassDiagram(diagram);
  const rect = (id: string) => layout.elements.get(id)!;
  const paint: Paint | undefined = comparison && {
    marks: comparison.marks,
    colors: MARK_COLORS[options.theme ?? 'light'],
  };

  const { relations, texts } = drawClassRelations(diagram, layout);
  const lines = relations.map(({ relation, points }) =>
    relationLine(relation, points, theme, prefix, paint),
  );
  const marked = new Map(relations.map(({ relation }) => [relation.id, relation]));
  const labels = texts.map((text) =>
    textDrawing(text, theme, paint, paint?.marks.get(marked.get(text.relationId)!)),
  );
  const badges = paint ? relationBadges(relations, texts, theme, paint) : [];

  const { annotations } = layout;
  const { behind = [], front = [] } = annotations
    ? drawAnnotations(diagram.annotations ?? [], annotations, theme, paint)
    : {};

  const drawn: Drawn[] = [
    ...behind,
    ...outerPackagesFirst(diagram).map((p) => packageBox(p, rect(p.id), theme, paint)),
    ...lines,
    ...diagram.classes.map((c) => classCard(c, rect(c.id), theme, paint)),
    ...labels,
    ...badges,
    ...front,
  ];
  let view = viewOf(drawn.map(({ box }) => box));
  if (paint) {
    const key = legend(view, theme, paint.colors);
    drawn.push(key);
    view = viewOf([view, key.box]);
  }

  const alternative = alternativeText(diagram, describeClassDiagram(comparison?.now ?? diagram));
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
      classMarkerDefs(prefix, { line: theme.muted, hollow: theme.card }, diagram.relations),
      ...(paint
        ? MARKS.map((mark) =>
            classMarkerDefs(
              `${prefix}${mark}-`,
              { line: paint.colors[mark], hollow: theme.card },
              diagram.relations,
            ),
          )
        : []),
    ].join('\n'),
    drawn.map(({ svg }) => svg),
  );
}

/** A badge for each marked relation, beside its label or else in the middle of its line. */
function relationBadges(
  relations: ClassRelationDrawing['relations'],
  texts: readonly RelationText[],
  theme: SvgTheme,
  { marks, colors }: Paint,
): Drawn[] {
  return relations.flatMap(({ relation, points }) => {
    const mark = marks.get(relation);
    if (!mark) return [];
    const label = texts.find((t) => t.relationId === relation.id && t.role === 'label');
    const { x, y } = label
      ? { x: label.box.x - BADGE, y: label.box.y + label.box.height / 2 }
      : middle(points);
    return [
      {
        svg: badge(mark, x, y, colors, theme),
        box: { x: x - BADGE, y: y - BADGE, width: 2 * BADGE, height: 2 * BADGE },
      },
    ];
  });
}

function packageBox(p: Package, box: Rect, theme: SvgTheme, paint?: Paint): Drawn {
  const mark = paint?.marks.get(p);
  const nameFill = paint && !mark ? theme.muted : theme.text;
  const { x, y, width, height } = box;
  const room = width - 2 * CARD.paddingX;
  const name = cut(p.name, room);
  const rest = room - textSize(name).width - CARD.paddingX;
  // A layer that only repeats the name says nothing.
  const told = p.layer && p.layer.toLowerCase() !== p.name.toLowerCase() ? p.layer : '';
  const layer = told && rest >= textSize('xxxx').width ? cut(told, rest) : '';
  const parts = [
    `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${RADIUS}" fill="${theme.muted}" fill-opacity="0.06" stroke="${theme.border}"/>`,
    textElement(name, x + CARD.paddingX, y + 16, { size: 13, weight: 600, fill: nameFill }),
  ];
  if (layer) {
    parts.push(
      textElement(layer, x + width - CARD.paddingX, y + 16, {
        size: 11,
        fill: theme.muted,
        anchor: 'end',
      }),
    );
  }
  if (mark) {
    parts.push(outline(mark, box, RADIUS, paint!.colors), badge(mark, x, y, paint!.colors, theme));
  }
  return { svg: `<g>${parts.join('')}</g>`, box };
}

/** A card like those of Ariadne: an accent bar, the head, then the parts with lines between. */
function classCard(c: Class, box: Rect, theme: SvgTheme, paint?: Paint): Drawn {
  const { x, y, width, height } = box;
  const right = x + width;
  const mark = paint?.marks.get(c);
  const muted = paint !== undefined && !mark;
  const parts = [
    `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${RADIUS}" fill="${theme.card}" stroke="${theme.border}"/>`,
    // Along the top edge, following the rounded corners.
    `<path d="M${num(x)} ${num(y + RADIUS)}Q${num(x)} ${num(y)} ${num(x + RADIUS)} ${num(y)}H${num(right - RADIUS)}Q${num(right)} ${num(y)} ${num(right)} ${num(y + RADIUS)}V${num(y + ACCENT)}H${num(x)}Z" fill="${muted ? theme.border : accentColor(c.color, theme)}"/>`,
  ];
  if (mark) parts.push(outline(mark, box, RADIUS, paint!.colors));
  /** Drawn last, so that no line of the card runs over them. */
  const badges = mark ? [badge(mark, x, y, paint!.colors, theme)] : [];

  let top = y;
  for (const { part, texts } of classCompartments(c)) {
    if (part !== 'head') {
      parts.push(`<path d="M${num(x)} ${num(top)}H${num(right)}" stroke="${theme.border}"/>`);
    }
    let line = top + CARD.paddingY;
    texts.forEach((value, index) => {
      const isName = part === 'head' && index === texts.length - 1;
      const member =
        part === 'attributes'
          ? c.attributes[index]
          : part === 'methods'
            ? c.methods[index]
            : undefined;
      const rowMark = member && paint?.marks.get(member);
      const text = muted && !rowMark ? theme.muted : theme.text;
      const style: TextStyle = isName
        ? { size: 13, weight: 700, italic: c.abstract, fill: text }
        : part === 'head'
          ? { size: 11, fill: theme.muted }
          : {
              size: 12,
              fill: part === 'notes' ? theme.muted : text,
              // As UML writes a static and an abstract member.
              underline: member?.static,
              italic: member && 'abstract' in member && member.abstract,
            };
      const rows = value.split('\n');
      if (rowMark) {
        const row = {
          x: x + 3,
          y: line + 1,
          width: width - 6,
          height: rows.length * CARD.line - 2,
        };
        parts.push(outline(rowMark, row, 3, paint!.colors));
        badges.push(badge(rowMark, x, line + CARD.line / 2, paint!.colors, theme));
      }
      for (const row of rows) {
        parts.push(textElement(row, x + CARD.paddingX, line + CARD.line / 2, style));
        line += CARD.line;
      }
    });
    top = line + CARD.paddingY;
  }
  return { svg: `<g>${parts.join('')}${badges.join('')}</g>`, box };
}

function relationLine(
  relation: Relation,
  points: readonly Point[],
  theme: SvgTheme,
  prefix: string,
  paint?: Paint,
): Drawn {
  const { start, end, dashed } = classRelationStyle(relation);
  const mark = paint?.marks.get(relation);
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const stroke = mark
    ? `stroke="${paint!.colors[mark]}" stroke-width="2"`
    : `stroke="${theme.muted}" stroke-width="1.5"${paint ? ` opacity="${FADED}"` : ''}`;
  const dash = mark === 'removed' ? REMOVED_DASH : dashed ? '6 4' : '';
  const markers = mark ? `${prefix}${mark}-` : prefix;
  return {
    svg:
      `<path d="${roundedPath(points, CORNER)}" fill="none" ${stroke}` +
      `${dash ? ` stroke-dasharray="${dash}"` : ''}${markerAttribute('start', start, markers)}${markerAttribute('end', end, markers)}/>`,
    box: {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    },
  };
}

function textDrawing(
  { role, text, x, y, anchor, box }: RelationText,
  theme: SvgTheme,
  paint?: Paint,
  mark?: Mark,
): Drawn {
  const fill = paint && !mark ? theme.muted : theme.text;
  if (role !== 'label') {
    return { svg: textElement(text, x, y, { size: 11, fill: theme.muted, anchor }), box };
  }
  const rows = textLines(text, x, box.y, CARD.line, {
    size: 12,
    fill,
    anchor: 'middle',
  });
  return {
    svg: `<g><rect x="${num(box.x)}" y="${num(box.y)}" width="${num(box.width)}" height="${num(box.height)}" rx="4" fill="${theme.background}"/>${rows}</g>`,
    box,
  };
}
