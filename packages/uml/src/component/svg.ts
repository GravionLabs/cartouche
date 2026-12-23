import {
  accentColor,
  alternativeText,
  lineLabel,
  markerAttribute,
  markerDefs,
  num,
  OPEN_ARROW,
  roundedPath,
  socket,
  svgDocument,
  textElement,
  textLines,
  type SvgTheme,
  THEMES,
  viewOf,
} from '@gravionlabs/cartouche-drawing';
import type { Point, Rect, SvgOptions } from '@gravionlabs/cartouche-format';
import { ancestorsOf, nestingOf } from '../nested/nesting';
import { describeComponentDiagram } from './describe';
import { layoutComponentDiagram } from './layout';
import type { ComponentDiagram, ComponentElement, ComponentRelation } from './model';
import { type ComponentText, CORNER, drawComponentRelations } from './relations';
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

interface Drawn {
  readonly svg: string;
  readonly box: Rect;
}

/**
 * The diagram as a standalone SVG, from `layoutComponentDiagram`. The same diagram and options give
 * the same text. A relation from or to an element that does not exist is left out.
 */
export function renderComponentDiagramSvg(
  diagram: ComponentDiagram,
  options: SvgOptions = {},
): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutComponentDiagram(diagram);
  const rect = (id: string) => layout.elements.get(id)!;
  const nesting = nestingOf(diagram.elements);
  const { relations, sockets, texts } = drawComponentRelations(diagram, layout);

  // The outer elements first, so that what lies in them is on top.
  const holders = diagram.elements
    .filter(({ id }) => nesting.childrenOf.has(id))
    .map((element) => ({ element, depth: ancestorsOf(nesting, element.id).length }))
    .sort((a, b) => a.depth - b.depth)
    .map(({ element }) => element);
  const drawn: Drawn[] = [
    ...holders.map((element) => holderBox(element, rect(element.id), theme)),
    ...relations.map(({ relation, points }) => relationLine(relation, points, theme, prefix)),
    ...diagram.elements
      .filter(({ id }) => !nesting.childrenOf.has(id))
      .map((element) =>
        isCircle(element, nesting)
          ? interfaceShape(element, rect(element.id), theme)
          : leaf(element, rect(element.id), theme),
      ),
    // A half circle lies within the rectangle of its interface.
    ...sockets.map(({ interfaceId, center, side }) => ({
      svg: socket(center, COMPONENT_CARD.socket, side, theme.muted),
      box: rect(interfaceId),
    })),
    ...texts.map((text) => label(text, theme)),
  ];

  return svgDocument(
    {
      name: diagram.name,
      alternative: alternativeText(diagram, describeComponentDiagram(diagram)),
      idPrefix: prefix,
    },
    viewOf(drawn.map(({ box }) => box)),
    theme,
    markerDefs({ arrow: OPEN_ARROW }, prefix, { line: theme.muted, hollow: theme.card }, NAMESPACE),
    drawn.map(({ svg }) => svg),
  );
}

const stroke = ({ color }: ComponentElement, theme: SvgTheme): string =>
  color ? accentColor(color, theme) : theme.border;

const outline = ({ x, y, width, height }: Rect, attributes: string): string =>
  `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${RADIUS}" ${attributes}/>`;

/** The symbol of a component: a box with two small ones over its left side. */
function symbol({ x, y, width }: Rect, element: ComponentElement, theme: SvgTheme): string {
  const color = element.color ? accentColor(element.color, theme) : theme.muted;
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
      fill: isName ? theme.text : theme.muted,
    });
  });
}

/** A package as a folder: its name in a tab on top of its body. */
function folder(element: ComponentElement, box: Rect, theme: SvgTheme, fill: string): string[] {
  const { line, paddingX, tabPaddingY } = COMPONENT_CARD;
  const { x, y, width, height } = box;
  const tab = tabSize(element);
  const look = `${fill} stroke="${stroke(element, theme)}" stroke-width="1.5"`;
  return [
    `<path d="M${num(x)} ${num(y + tab.height)}V${num(y)}H${num(x + tab.width)}V${num(y + tab.height)}" ${look}/>`,
    outline({ x, y: y + tab.height, width, height: height - tab.height }, look),
    textLines(element.name, x + paddingX, y + tabPaddingY, line, {
      size: 13,
      weight: 700,
      fill: theme.text,
    }),
  ];
}

/** An element with others inside: a folder, or a frame with its name in the heading. */
function holderBox(element: ComponentElement, box: Rect, theme: SvgTheme): Drawn {
  const fill = `fill="${theme.muted}" fill-opacity="0.06"`;
  if (element.type === 'package') {
    return { svg: `<g>${folder(element, box, theme, fill).join('')}</g>`, box };
  }
  const line = box.y + componentSize(element, true).height;
  const parts = [
    outline(box, `${fill} stroke="${stroke(element, theme)}" stroke-width="1.5"`),
    ...(element.type === 'component' ? [symbol(box, element, theme)] : []),
    ...heading(element, box, theme, true),
    `<path d="M${num(box.x)} ${num(line)}H${num(box.x + box.width)}" stroke="${stroke(element, theme)}"/>`,
  ];
  return { svg: `<g>${parts.join('')}</g>`, box };
}

/** The card of a component, or the folder of an empty package. */
function leaf(element: ComponentElement, box: Rect, theme: SvgTheme): Drawn {
  if (element.type === 'package') {
    return { svg: `<g>${folder(element, box, theme, `fill="${theme.card}"`).join('')}</g>`, box };
  }
  const card = outline(
    box,
    `fill="${theme.card}" stroke="${stroke(element, theme)}" stroke-width="1.5"`,
  );
  const parts = [card, symbol(box, element, theme), ...heading(element, box, theme, false)];
  return { svg: `<g>${parts.join('')}</g>`, box };
}

/** A circle with the name below. */
function interfaceShape(element: ComponentElement, box: Rect, theme: SvgTheme): Drawn {
  const center = interfaceCircle(box);
  const color = element.color ? accentColor(element.color, theme) : theme.muted;
  const circle = `<circle cx="${num(center.x)}" cy="${num(center.y)}" r="${COMPONENT_CARD.radius}" fill="${theme.card}" stroke="${color}" stroke-width="1.5"/>`;
  const name = textLines(element.name, center.x, interfaceName(box).y, COMPONENT_CARD.line, {
    size: 12,
    fill: theme.text,
    anchor: 'middle',
  });
  return { svg: `<g>${circle}${name}</g>`, box };
}

function relationLine(
  { kind }: ComponentRelation,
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

function label({ text, x, box }: ComponentText, theme: SvgTheme): Drawn {
  return { svg: lineLabel(text, x, box, COMPONENT_CARD.line, theme), box };
}
