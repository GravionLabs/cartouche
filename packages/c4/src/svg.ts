import { nestingOf, ancestorsOf } from '@gravionlabs/cartouche-format';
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
  type SvgTheme,
  textElement,
  THEMES,
  viewOf,
} from '@gravionlabs/cartouche-drawing';
import type { Rect, SvgOptions } from '@gravionlabs/cartouche-format';
import { describeC4Diagram } from './describe';
import { layoutC4Diagram } from './layout';
import { type C4Legend, C4_LEGEND } from './legend';
import type { C4Diagram, C4Element } from './model';
import { C4_CARD, c4Texts, insetsOf, type C4Look, lookOf } from './size';

const NAMESPACE = 'c4';
/** The radius of the corners of a line. */
const CORNER = 8;
/** How far inside its outline the second one of an external element runs. */
const SECOND = 4;

/**
 * The diagram as a standalone SVG with a legend, from `layoutC4Diagram`. The same diagram and
 * options give the same text. A relation from or to an element that does not exist is left out.
 */
export function renderC4DiagramSvg(diagram: C4Diagram, options: SvgOptions = {}): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutC4Diagram(diagram);
  const nesting = nestingOf(diagram.elements);
  const rect = (id: string) => layout.elements.get(id)!;
  const stroke = ({ color, external }: C4Element) =>
    color ? accentColor(color, theme) : external ? theme.muted : theme.primary;

  // The outer elements first, so that what lies in them is on top.
  const holders = diagram.elements
    .filter(({ id }) => nesting.childrenOf.has(id))
    .map((element) => ({ element, depth: ancestorsOf(nesting, element.id).length }))
    .sort((a, b) => a.depth - b.depth)
    .map(({ element }) => element);

  const parts = [
    ...holders.map((element) => frame(element, rect(element.id), stroke(element), theme)),
    ...[...layout.routes.values()].map(
      (points) =>
        `<path d="${roundedPath(points, CORNER)}" fill="none" stroke="${theme.muted}" stroke-width="1.5"${markerAttribute('end', 'arrow', prefix, NAMESPACE)}/>`,
    ),
    ...diagram.elements
      .filter(({ id }) => !nesting.childrenOf.has(id))
      .map((element) => card(element, rect(element.id), stroke(element), theme)),
    ...layout.labels.map(({ text, x, box }) => lineLabel(text, x, box, C4_CARD.line, theme)),
    ...(layout.legend ? [legend(layout.legend, theme)] : []),
  ];

  return svgDocument(
    {
      name: diagram.name,
      alternative: alternativeText(diagram, describeC4Diagram(diagram)),
      idPrefix: prefix,
    },
    viewOf(layout.legend ? [layout.bounds] : []),
    theme,
    markerDefs({ arrow: OPEN_ARROW }, prefix, { line: theme.muted, hollow: theme.card }, NAMESPACE),
    parts,
  );
}

const path = (d: string, attributes: string): string => `<path d="${d}" ${attributes}/>`;

const circle = (cx: number, cy: number, r: number, attributes: string): string =>
  `<circle cx="${num(cx)}" cy="${num(cy)}" r="${num(r)}" ${attributes}/>`;

const rectangle = ({ x, y, width, height }: Rect, radius: number, attributes: string): string =>
  `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${num(radius)}" ${attributes}/>`;

/** The outline of a look in a box; the measures shrink with a small box. */
function outline(look: C4Look, box: Rect, attributes: string): string {
  const { x, y, width, height } = box;
  const right = x + width;
  const bottom = y + height;
  if (look === 'database') {
    const lid = Math.min(C4_CARD.lid, height / 5);
    const half = num(width / 2);
    return path(
      `M${num(x)} ${num(y + lid)}A${half} ${num(lid)} 0 0 1 ${num(right)} ${num(y + lid)}V${num(bottom - lid)}A${half} ${num(lid)} 0 0 1 ${num(x)} ${num(bottom - lid)}Z`,
      attributes,
    );
  }
  if (look === 'queue') {
    const cap = Math.min(C4_CARD.cap, width / 5);
    const half = num(height / 2);
    return path(
      `M${num(x + cap)} ${num(y)}H${num(right - cap)}A${num(cap)} ${half} 0 0 1 ${num(right - cap)} ${num(bottom)}H${num(x + cap)}A${num(cap)} ${half} 0 0 1 ${num(x + cap)} ${num(y)}Z`,
      attributes,
    );
  }
  const radius =
    look === 'person' ? Math.min(C4_CARD.round, height / 3) : look === 'boundary' ? 8 : 4;
  return rectangle(box, radius, attributes);
}

/** The outline with what else tells a look apart, and a second outline for an external element. */
function shape(
  look: C4Look,
  box: Rect,
  { external, color, fill }: { external: boolean; color: string; fill: string },
): string {
  const { x, y, width, height } = box;
  const line = `stroke="${color}" stroke-width="1.5"`;
  const dashed = look === 'boundary' ? ' stroke-dasharray="12 6"' : '';
  const parts = [outline(look, box, `${fill} ${line}${dashed}`)];
  if (external) {
    const by = Math.min(SECOND, height / 6);
    const inner = { x: x + by, y: y + by, width: width - 2 * by, height: height - 2 * by };
    parts.push(outline(look, inner, `fill="none" stroke="${color}"`));
  }
  if (look === 'database') {
    const lid = Math.min(C4_CARD.lid, height / 5);
    parts.push(
      path(
        `M${num(x)} ${num(y + lid)}A${num(width / 2)} ${num(lid)} 0 0 0 ${num(x + width)} ${num(y + lid)}`,
        `fill="none" ${line}`,
      ),
    );
  }
  if (look === 'queue') {
    const cap = Math.min(C4_CARD.cap, width / 5);
    parts.push(
      path(
        `M${num(x + width - cap)} ${num(y)}A${num(cap)} ${num(height / 2)} 0 0 0 ${num(x + width - cap)} ${num(y + height)}`,
        `fill="none" ${line}`,
      ),
    );
  }
  if (look === 'application') {
    const bar = Math.min(C4_CARD.bar, height / 3);
    parts.push(path(`M${num(x)} ${num(y + bar)}H${num(x + width)}`, `fill="none" ${line}`));
    for (const dot of [1, 2, 3]) {
      parts.push(circle(x + (dot * bar * 2) / 3, y + bar / 2, bar / 7, `fill="${color}"`));
    }
  }
  if (look === 'person') {
    const scale = Math.min(1, height / 48);
    const middle = x + width / 2;
    const reach = 11 * scale;
    parts.push(
      circle(middle, y + 13 * scale, 6 * scale, `fill="none" ${line}`),
      path(
        `M${num(middle - reach)} ${num(y + 32 * scale)}A${num(reach)} ${num(reach)} 0 0 1 ${num(middle + reach)} ${num(y + 32 * scale)}Z`,
        `fill="none" ${line}`,
      ),
    );
  }
  return parts.join('');
}

/** A card with its name, type and description in its middle. */
function card(element: C4Element, box: Rect, color: string, theme: SvgTheme): string {
  const look = lookOf(element);
  const { line, paddingY } = C4_CARD;
  const { top, left, right } = insetsOf(look);
  const texts = c4Texts(element);
  const middle = box.x + left + (box.width - left - right) / 2;
  const rows = [
    ...texts.name.map((row) => [row, { size: 13, weight: 700, fill: theme.text }] as const),
    ...texts.type.map((row) => [row, { size: 11, fill: theme.muted }] as const),
    ...texts.description.map((row) => [row, { size: 12, fill: theme.text }] as const),
  ].map(([row, style], index) =>
    textElement(row, middle, box.y + top + paddingY + (index + 0.5) * line, {
      ...style,
      anchor: 'middle',
    }),
  );
  const drawn = shape(look, box, {
    external: element.external === true,
    color,
    fill: `fill="${theme.card}"`,
  });
  return `<g>${drawn}${rows.join('')}</g>`;
}

/** An element with others inside, and a boundary: a dashed frame with its heading at the left. */
function frame(element: C4Element, box: Rect, color: string, theme: SvgTheme): string {
  const { line, paddingX, paddingY } = C4_CARD;
  const texts = c4Texts(element, true);
  const rows = [...texts.name, ...texts.type].map((row, index) =>
    textElement(
      row,
      box.x + paddingX,
      box.y + paddingY + (index + 0.5) * line,
      index < texts.name.length
        ? { size: 13, weight: 700, fill: theme.text }
        : { size: 11, fill: theme.muted },
    ),
  );
  const drawn = shape('boundary', box, {
    external: element.external === true,
    color,
    fill: `fill="${theme.muted}" fill-opacity="0.06"`,
  });
  return `<g>${drawn}${rows.join('')}</g>`;
}

function legend({ box, entries }: C4Legend, theme: SvgTheme): string {
  const { padding, row, swatch, gap, title } = C4_LEGEND;
  const x = box.x + padding;
  const middle = (index: number) => box.y + padding + (index + 0.5) * row;
  const rows = entries.map(({ look, external, text }, index) => {
    const y = middle(index + 1);
    const sample = shape(
      look,
      { x, y: y - swatch.height / 2, ...swatch },
      { external, color: external ? theme.muted : theme.primary, fill: `fill="${theme.card}"` },
    );
    const name = textElement(text, x + swatch.width + gap, y, { size: 12, fill: theme.text });
    return sample + name;
  });
  const frameOf = rectangle(box, 6, `fill="${theme.background}" stroke="${theme.border}"`);
  const head = textElement(title, x, middle(0), { size: 13, weight: 700, fill: theme.text });
  return `<g>${frameOf}${head}${rows.join('')}</g>`;
}
