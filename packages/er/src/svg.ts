import {
  accentColor,
  alternativeText,
  markerAttribute,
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
import { CORNER, layoutErDiagram } from './layout';
import { erMarkerDefs } from './markers';
import type { Entity, ErDiagram, Relationship } from './model';
import { drawErRelationships, type RelationshipText } from './relations';
import { ENTITY_CARD, entityCompartments, marksWidth, oneLine } from './size';

const RADIUS = 6;
const ACCENT = 3;

/** A piece of the drawing and the room it takes, so that nothing is cut off. */
interface Drawn {
  readonly svg: string;
  readonly box: Rect;
}

/**
 * The diagram as a standalone SVG in crow's foot notation, from `layoutErDiagram`. The same diagram
 * and options give the same text. A relationship to an entity that does not exist is left out.
 */
export function renderErDiagramSvg(diagram: ErDiagram, options: SvgOptions = {}): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutErDiagram(diagram);
  const { relationships, signs, texts } = drawErRelationships(diagram, layout);

  const drawn = [
    ...relationships.map(({ relationship, points }) =>
      relationshipLine(relationship, points, theme, prefix),
    ),
    ...diagram.entities.map((e) => entityCard(e, layout.elements.get(e.id)!, theme)),
    ...texts.map((text) => label(text, theme)),
  ];
  const view = viewOf([...drawn.map(({ box }) => box), ...signs]);

  return svgDocument(
    {
      name: diagram.name,
      alternative: alternativeText(diagram, describeErDiagram(diagram)),
      idPrefix: prefix,
    },
    view,
    theme,
    erMarkerDefs(prefix, { line: theme.muted, hollow: theme.background }),
    drawn.map(({ svg }) => svg),
  );
}

/** A card: an accent bar, the name, then the attributes of the key and the others, a line between. */
function entityCard(entity: Entity, box: Rect, theme: SvgTheme): Drawn {
  const { x, y, width, height } = box;
  const right = x + width;
  const { line, paddingX, paddingY } = ENTITY_CARD;
  const parts = [
    `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${RADIUS}" fill="${theme.card}" stroke="${theme.border}"/>`,
    // Along the top edge, following the rounded corners.
    `<path d="M${num(x)} ${num(y + RADIUS)}Q${num(x)} ${num(y)} ${num(x + RADIUS)} ${num(y)}H${num(right - RADIUS)}Q${num(right)} ${num(y)} ${num(right)} ${num(y + RADIUS)}V${num(y + ACCENT)}H${num(x)}Z" fill="${accentColor(entity.color, theme)}"/>`,
    textElement(oneLine(entity.name), x + paddingX, y + paddingY + line / 2, {
      size: 13,
      weight: 700,
      fill: theme.text,
    }),
  ];

  const marks = marksWidth(entity);
  let top = y + line + 2 * paddingY;
  for (const rows of entityCompartments(entity)) {
    parts.push(`<path d="M${num(x)} ${num(top)}H${num(right)}" stroke="${theme.border}"/>`);
    let middle = top + paddingY + line / 2;
    for (const row of rows) {
      if (row.marks) {
        parts.push(
          textElement(row.marks, x + paddingX, middle, {
            size: 11,
            weight: 600,
            fill: theme.muted,
          }),
        );
      }
      parts.push(
        textElement(row.name, x + paddingX + marks, middle, { size: 12, fill: theme.text }),
      );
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
    top += rows.length * line + 2 * paddingY;
  }
  return { svg: `<g>${parts.join('')}</g>`, box };
}

function relationshipLine(
  { cardinality, identifying }: Relationship,
  points: readonly Point[],
  theme: SvgTheme,
  prefix: string,
): Drawn {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const left = xs.reduce((a, b) => Math.min(a, b));
  const top = ys.reduce((a, b) => Math.min(a, b));
  return {
    svg:
      `<path d="${roundedPath(points, CORNER)}" fill="none" stroke="${theme.muted}" stroke-width="1.5"` +
      `${identifying ? '' : ' stroke-dasharray="6 4"'}` +
      `${markerAttribute('start', `${cardinality.from}-start`, prefix, 'er')}` +
      `${markerAttribute('end', `${cardinality.to}-end`, prefix, 'er')}/>`,
    box: {
      x: left,
      y: top,
      width: xs.reduce((a, b) => Math.max(a, b)) - left,
      height: ys.reduce((a, b) => Math.max(a, b)) - top,
    },
  };
}

function label({ text, x, y, box }: RelationshipText, theme: SvgTheme): Drawn {
  return {
    svg:
      `<g><rect x="${num(box.x)}" y="${num(box.y)}" width="${num(box.width)}" height="${num(box.height)}" rx="4" fill="${theme.background}"/>` +
      `${textElement(text, x, y, { size: 12, fill: theme.text, anchor: 'middle' })}</g>`,
    box,
  };
}
