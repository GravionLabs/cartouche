import {
  accentColor,
  alternativeText,
  annotationSentence,
  badge,
  type Comparison,
  drawAnnotations,
  FADED,
  legend,
  MARK_COLORS,
  num,
  outline,
  type Paint,
  REMOVED_DASH,
  roundedPath,
  svgDocument,
  type SvgTheme,
  textLines,
  THEMES,
  viewOf,
} from '@gravionlabs/cartouche-drawing';
import type { NodeColor, Rect, SvgOptions } from '@gravionlabs/cartouche-format';
import { branchColors } from './color';
import { describeMindMap } from './describe';
import { layoutMindMap } from './layout';
import type { MindMap, MindMapNode } from './model';
import { NODE_CARD, nodeLines } from './size';

const RADIUS = 8;
const CORNER = 8;

/**
 * The whole map as a standalone SVG, from `layoutMindMap`: nothing is folded. The same map and
 * options give the same text.
 */
export function renderMindMapSvg(map: MindMap, options: SvgOptions = {}): string {
  return drawMindMap(map, options, branchColors(map));
}

/**
 * {@link renderMindMapSvg} with the colors of the branches given, and with a `comparison` for a map
 * that holds two states: what it marks stands out, the rest is muted, and a legend says what the
 * marks mean.
 */
export function drawMindMap(
  map: MindMap,
  options: SvgOptions,
  colors: ReadonlyMap<string, NodeColor>,
  comparison?: Comparison<MindMap>,
): string {
  const theme = THEMES[options.theme ?? 'light'];
  const layout = layoutMindMap(map);
  const paint: Paint | undefined = comparison && {
    marks: comparison.marks,
    colors: MARK_COLORS[options.theme ?? 'light'],
  };

  const lines: string[] = [];
  const cards: string[] = [];
  /** Drawn last, so that no card runs over them. */
  const badges: string[] = [];
  const draw = (node: MindMapNode): void => {
    const route = layout.routes.get(node.id);
    const color = colors.get(node.id);
    const mark = paint?.marks.get(node);
    const muted = paint !== undefined && !mark;
    if (route) {
      lines.push(
        `<path d="${roundedPath(route, CORNER)}" fill="none" stroke="${mark ? paint!.colors[mark] : accentColor(color, theme)}" stroke-width="2"` +
          `${mark === 'removed' ? ` stroke-dasharray="${REMOVED_DASH}"` : ''}${muted ? ` opacity="${FADED}"` : ''}/>`,
      );
    }
    const box = layout.elements.get(node.id)!;
    const border = muted ? theme.border : accentColor(route ? color : map.root.color, theme);
    cards.push(
      card(
        node.text,
        box,
        theme,
        border,
        muted ? theme.muted : theme.text,
        !route,
        mark ? outline(mark, box, RADIUS, paint!.colors) : '',
      ),
    );
    if (mark) badges.push(badge(mark, box.x, box.y, paint!.colors, theme));
    for (const child of node.children) draw(child);
  };
  draw(map.root);

  const { annotations } = layout;
  const { behind = [], front = [] } = annotations
    ? drawAnnotations(map.annotations ?? [], annotations, theme, paint)
    : {};

  let view = viewOf([layout.bounds]);
  if (paint) {
    const key = legend(view, theme, paint.colors);
    badges.push(key.svg);
    view = viewOf([view, key.box]);
  }

  const alternative = alternativeText(map, describeMindMap(comparison?.now ?? map));
  return svgDocument(
    {
      name: map.name,
      alternative: [
        comparison?.summary,
        alternative,
        annotations && annotationSentence(map.annotations ?? [], annotations, paint),
      ]
        .filter(Boolean)
        .join(' '),
      idPrefix: options.idPrefix ?? '',
      background: options.background,
    },
    view,
    theme,
    '',
    // The lines before the cards: they end at the edges of these.
    [
      ...behind.map(({ svg }) => svg),
      ...lines,
      ...cards,
      ...front.map(({ svg }) => svg),
      ...badges,
    ],
  );
}

/** A card with the text in its middle; the root has a heavier border. */
function card(
  text: string,
  box: Rect,
  theme: SvgTheme,
  border: string,
  fill: string,
  root: boolean,
  mark: string,
): string {
  const { x, y, width, height } = box;
  return (
    `<g><rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${RADIUS}" fill="${theme.card}" stroke="${border}" stroke-width="${root ? 3 : 1.5}"/>${mark}` +
    `${textLines(
      nodeLines(text).join('\n'),
      x + width / 2,
      y + NODE_CARD.paddingY,
      NODE_CARD.line,
      {
        size: 13,
        ...(root ? { weight: 700 } : {}),
        fill,
        anchor: 'middle',
      },
    )}</g>`
  );
}
