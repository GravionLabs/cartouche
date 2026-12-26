import {
  accentColor,
  alternativeText,
  num,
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
  const theme = THEMES[options.theme ?? 'light'];
  const layout = layoutMindMap(map);
  const colors = branchColors(map);

  const lines: string[] = [];
  const cards: string[] = [];
  const draw = (node: MindMapNode): void => {
    const route = layout.routes.get(node.id);
    const color = colors.get(node.id);
    if (route) {
      lines.push(
        `<path d="${roundedPath(route, CORNER)}" fill="none" stroke="${accentColor(color, theme)}" stroke-width="2"/>`,
      );
    }
    const box = layout.elements.get(node.id)!;
    cards.push(card(node.text, box, theme, route ? color : map.root.color, !route));
    for (const child of node.children) draw(child);
  };
  draw(map.root);

  return svgDocument(
    {
      name: map.name,
      alternative: alternativeText(map, describeMindMap(map)),
      idPrefix: options.idPrefix ?? '',
    },
    viewOf([layout.bounds]),
    theme,
    '',
    // The lines first: they end at the edges of the cards.
    [...lines, ...cards],
  );
}

/** A card with the text in its middle, its border in the color of its branch; the root is heavier. */
function card(
  text: string,
  box: Rect,
  theme: SvgTheme,
  color: NodeColor | undefined,
  root: boolean,
): string {
  const { x, y, width, height } = box;
  return (
    `<g><rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${RADIUS}" fill="${theme.card}" stroke="${accentColor(color, theme)}" stroke-width="${root ? 3 : 1.5}"/>` +
    `${textLines(
      nodeLines(text).join('\n'),
      x + width / 2,
      y + NODE_CARD.paddingY,
      NODE_CARD.line,
      {
        size: 13,
        ...(root ? { weight: 700 } : {}),
        fill: theme.text,
        anchor: 'middle',
      },
    )}</g>`
  );
}
