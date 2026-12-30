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
  socket,
  svgDocument,
  textElement,
  textLines,
  type SvgTheme,
  THEMES,
  viewOf,
  lineBadges,
  marked,
  textColor,
} from '@gravionlabs/cartouche-drawing';
import {
  type Point,
  type Rect,
  type SvgOptions,
  ancestorsOf,
  nestingOf,
} from '@gravionlabs/cartouche-format';
import { describeComponentDiagram } from './describe';
import { layoutComponentDiagram } from './layout';
import type { ComponentDiagram, ComponentElement, ComponentRelation } from './model';
import {
  type ComponentSocket,
  type ComponentText,
  CORNER,
  drawComponentRelations,
} from './relations';
import { isCircle } from './routes';
import {
  COMPONENT_CARD,
  componentSize,
  componentTexts,
  interfaceCircle,
  interfaceName,
  tabSize,
} from './size';

const RADIUS = 6;
const NAMESPACE = 'component';

/**
 * The diagram as a standalone SVG, from `layoutComponentDiagram`. The same diagram and options give
 * the same text. A relation from or to an element that does not exist is left out.
 */
export function renderComponentDiagramSvg(
  diagram: ComponentDiagram,
  options: SvgOptions = {},
): string {
  return drawComponentDiagram(diagram, options);
}

/**
 * {@link renderComponentDiagramSvg}, with a `comparison` for a diagram that holds two states: what it
 * marks stands out, the rest is muted, and a legend says what the marks mean.
 */
export function drawComponentDiagram(
  diagram: ComponentDiagram,
  options: SvgOptions,
  comparison?: Comparison<ComponentDiagram>,
): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutComponentDiagram(diagram);
  const rect = (id: string) => layout.elements.get(id)!;
  const nesting = nestingOf(diagram.elements);
  const { relations, sockets, texts } = drawComponentRelations(diagram, layout);

  const paint: Paint | undefined = comparison && {
    marks: comparison.marks,
    colors: MARK_COLORS[options.theme ?? 'light'],
  };
  const drawnRelations = new Map(relations.map(({ relation }) => [relation.id, relation]));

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
    ...holders.map((element) => holderBox(element, rect(element.id), theme, paint)),
    ...relations.map(({ relation, points }) =>
      relationLine(relation, points, theme, prefix, paint),
    ),
    ...diagram.elements
      .filter(({ id }) => !nesting.childrenOf.has(id))
      .map((element) =>
        isCircle(element, nesting)
          ? interfaceShape(element, rect(element.id), theme, paint)
          : leaf(element, rect(element.id), theme, paint),
      ),
    // A half circle lies within the rectangle of its interface.
    ...sockets.map((half) => ({
      svg: socketShape(half, [...drawnRelations.values()], theme, paint),
      box: rect(half.interfaceId),
    })),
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

  const alternative = alternativeText(
    diagram,
    describeComponentDiagram(comparison?.now ?? diagram),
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
const colorOf = (element: ComponentElement, paint?: Paint): ComponentElement['color'] =>
  paint && !paint.marks.get(element) ? undefined : element.color;

const stroke = (element: ComponentElement, theme: SvgTheme, paint?: Paint): string => {
  const color = colorOf(element, paint);
  return color ? accentColor(color, theme) : theme.border;
};

const outline = ({ x, y, width, height }: Rect, attributes: string): string =>
  `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${RADIUS}" ${attributes}/>`;

/** The symbol of a component: a box with two small ones over its left side. */
function symbol(
  { x, y, width }: Rect,
  element: ComponentElement,
  theme: SvgTheme,
  paint?: Paint,
): string {
  const own = colorOf(element, paint);
  const color = own ? accentColor(own, theme) : theme.muted;
  const left = x + width - COMPONENT_CARD.paddingX - 10;
  const top = y + COMPONENT_CARD.paddingY;
  const part = (dx: number, dy: number, w: number, h: number) =>
    `<rect x="${num(left + dx)}" y="${num(top + dy)}" width="${w}" height="${h}" fill="${theme.card}" stroke="${color}"/>`;
  return part(0, 0, 10, 12) + part(-3, 2, 6, 3) + part(-3, 7, 6, 3);
}

/** «stereotype» and name, in the middle of a card and at the left of a heading. */
function heading(
  element: ComponentElement,
  { x, y, width }: Rect,
  theme: SvgTheme,
  holds: boolean,
  paint?: Paint,
): string[] {
  const { line, paddingX, paddingY, iconRoom } = COMPONENT_CARD;
  const texts = componentTexts(element);
  const middle = x + (width - (element.type === 'component' ? iconRoom : 0)) / 2;
  return [...texts.stereotype, ...texts.name].map((row, index) => {
    const isName = index >= texts.stereotype.length;
    return textElement(row, holds ? x + paddingX : middle, y + paddingY + (index + 0.5) * line, {
      size: isName ? 13 : 11,
      ...(isName ? { weight: 700 } : {}),
      ...(holds ? {} : { anchor: 'middle' as const }),
      fill: isName ? textColor(theme, element, paint) : theme.muted,
    });
  });
}

/** A package as a folder: its name in a tab on top of its body. */
function folder(
  element: ComponentElement,
  box: Rect,
  theme: SvgTheme,
  fill: string,
  paint?: Paint,
): string[] {
  const { line, paddingX, tabPaddingY } = COMPONENT_CARD;
  const { x, y, width, height } = box;
  const tab = tabSize(element);
  const look = `${fill} stroke="${stroke(element, theme, paint)}" stroke-width="1.5"`;
  return [
    `<path d="M${num(x)} ${num(y + tab.height)}V${num(y)}H${num(x + tab.width)}V${num(y + tab.height)}" ${look}/>`,
    outline({ x, y: y + tab.height, width, height: height - tab.height }, look),
    textLines(element.name, x + paddingX, y + tabPaddingY, line, {
      size: 13,
      weight: 700,
      fill: textColor(theme, element, paint),
    }),
  ];
}

/** An element with its parts, and the border of its mark around it. */
function group(
  element: ComponentElement,
  box: Rect,
  theme: SvgTheme,
  parts: readonly string[],
  paint?: Paint,
): Drawn {
  const mark = paint?.marks.get(element);
  const sign = mark && marked(mark, box, RADIUS, theme, paint!);
  return { svg: `<g>${parts.join('')}${sign?.svg ?? ''}</g>`, box: sign?.box ?? box };
}

/** An element with others inside: a folder, or a frame with its name in the heading. */
function holderBox(element: ComponentElement, box: Rect, theme: SvgTheme, paint?: Paint): Drawn {
  const fill = `fill="${theme.muted}" fill-opacity="0.06"`;
  if (element.type === 'package') {
    return group(element, box, theme, folder(element, box, theme, fill, paint), paint);
  }
  const line = box.y + componentSize(element, true).height;
  const color = stroke(element, theme, paint);
  const parts = [
    outline(box, `${fill} stroke="${color}" stroke-width="1.5"`),
    ...(element.type === 'component' ? [symbol(box, element, theme, paint)] : []),
    ...heading(element, box, theme, true, paint),
    `<path d="M${num(box.x)} ${num(line)}H${num(box.x + box.width)}" stroke="${color}"/>`,
  ];
  return group(element, box, theme, parts, paint);
}

/** The card of a component, or the folder of an empty package. */
function leaf(element: ComponentElement, box: Rect, theme: SvgTheme, paint?: Paint): Drawn {
  if (element.type === 'package') {
    const parts = folder(element, box, theme, `fill="${theme.card}"`, paint);
    return group(element, box, theme, parts, paint);
  }
  const card = outline(
    box,
    `fill="${theme.card}" stroke="${stroke(element, theme, paint)}" stroke-width="1.5"`,
  );
  const parts = [
    card,
    symbol(box, element, theme, paint),
    ...heading(element, box, theme, false, paint),
  ];
  return group(element, box, theme, parts, paint);
}

/** A circle with the name below. */
function interfaceShape(
  element: ComponentElement,
  box: Rect,
  theme: SvgTheme,
  paint?: Paint,
): Drawn {
  const center = interfaceCircle(box);
  const own = colorOf(element, paint);
  const color = own ? accentColor(own, theme) : theme.muted;
  const circle = `<circle cx="${num(center.x)}" cy="${num(center.y)}" r="${COMPONENT_CARD.radius}" fill="${theme.card}" stroke="${color}" stroke-width="1.5"/>`;
  const name = textLines(element.name, center.x, interfaceName(box).y, COMPONENT_CARD.line, {
    size: 12,
    fill: textColor(theme, element, paint),
    anchor: 'middle',
  });
  return group(element, box, theme, [circle, name], paint);
}

/**
 * A half circle. In a comparison it has the mark that all relations have which require its interface,
 * and none when they differ.
 */
function socketShape(
  { interfaceId, center, side }: ComponentSocket,
  relations: readonly ComponentRelation[],
  theme: SvgTheme,
  paint?: Paint,
): string {
  const half = (color: string) => socket(center, COMPONENT_CARD.socket, side, color);
  if (!paint) return half(theme.muted);
  const marks = new Set(
    relations
      .filter(({ kind, from, to }) => kind === 'requires' && to === interfaceId && from !== to)
      .map((relation) => paint.marks.get(relation)),
  );
  const [mark] = marks;
  if (marks.size > 1) return half(theme.muted);
  if (!mark) return `<g opacity="${FADED}">${half(theme.muted)}</g>`;
  const dash = mark === 'removed' ? ` stroke-dasharray="${REMOVED_DASH}"` : '';
  return `<g class="socket-${mark}"${dash}>${half(paint.colors[mark])}</g>`;
}

function relationLine(
  relation: ComponentRelation,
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
  { text, x, box }: ComponentText,
  theme: SvgTheme,
  relation: ComponentRelation,
  paint?: Paint,
): Drawn {
  const color = textColor(theme, relation, paint);
  return { svg: lineLabel(text, x, box, COMPONENT_CARD.line, theme, color), box };
}
