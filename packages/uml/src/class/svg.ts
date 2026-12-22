import type { Point, Rect, Size, SvgOptions } from '@gravionlabs/cartouche-format';
import {
  distance,
  escapeXml,
  num,
  roundedPath,
  textElement,
  type TextStyle,
  toward,
} from '../svg/markup';
import { type Ends, orthogonal } from '../svg/orthogonal';
import { accentColor, FONT, type SvgTheme, THEMES } from '../svg/theme';
import { layoutClassDiagram } from './layout';
import { CLASS_MARKERS, classMarkerDefs, CLASS_RELATION_STYLES } from './markers';
import type { Class, ClassDiagram, Package, Relation } from './model';
import { CARD, classCompartments, textSize } from './size';

const MARGIN = 24;
const RADIUS = 6;
const CORNER = 8;
const ACCENT = 3;
/** How far apart the middle pieces of relations between the same two classes run. */
const PARALLEL_GAP = 16;
/** How much of a line stays visible at each end of a label that lies on it. */
const VISIBLE = 6;
/** How far from its place a text is looked for, and in which steps. */
const REACH = 240;
const STEP = 4;

/** A piece of the drawing and the room it takes, so that nothing is cut off. */
interface Drawn {
  readonly svg: string;
  readonly box: Rect;
}

/**
 * The diagram as a standalone SVG, from `layoutClassDiagram`. The same diagram and options give the
 * same text. A relation to a class that does not exist is left out.
 */
export function renderClassDiagramSvg(diagram: ClassDiagram, options: SvgOptions = {}): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutClassDiagram(diagram);
  const rect = (id: string) => layout.elements.get(id)!;

  const cards = diagram.classes.map((c) => rect(c.id));
  const pairOf = ({ from, to }: Relation) => JSON.stringify([from, to].sort());
  const relations = diagram.relations.filter(({ id }) => layout.routes.has(id));
  const pairs = new Map<string, Relation[]>();
  for (const relation of relations) {
    const key = pairOf(relation);
    pairs.set(key, [...(pairs.get(key) ?? []), relation]);
  }

  const lines: Drawn[] = [];
  const routed: { relation: Relation; points: readonly Point[] }[] = [];
  for (const relation of relations) {
    const route = layout.routes.get(relation.id)!;
    const pair = pairs.get(pairOf(relation))!;
    // The loop of a class to itself already runs at right angles.
    const points =
      relation.from === relation.to
        ? route
        : orthogonal(
            route[0]!,
            route[route.length - 1]!,
            rect(relation.from),
            rect(relation.to),
            cards,
            (pair.indexOf(relation) - (pair.length - 1) / 2) * PARALLEL_GAP,
            straightEnds(relation),
          );
    lines.push(relationLine(relation, points, theme, prefix));
    routed.push({ relation, points });
  }
  const labels = relationTexts(routed, cards, theme);

  const drawn = [
    ...diagram.packages.map((p) => packageBox(p, rect(p.id), theme)),
    ...lines,
    ...diagram.classes.map((c) => classCard(c, rect(c.id), theme)),
    ...labels,
  ];
  const view = viewOf(drawn.map(({ box }) => box));

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(view.width)}" height="${num(view.height)}" viewBox="${num(view.x)} ${num(view.y)} ${num(view.width)} ${num(view.height)}" font-family="${escapeXml(FONT)}" role="img">`,
    `<title>${escapeXml(diagram.name)}</title>`,
    '<defs>',
    classMarkerDefs(prefix, { line: theme.muted, hollow: theme.card }),
    '</defs>',
    `<rect x="${num(view.x)}" y="${num(view.y)}" width="${num(view.width)}" height="${num(view.height)}" fill="${theme.background}"/>`,
    ...drawn.map(({ svg }) => svg),
    '</svg>',
    '',
  ].join('\n');
}

function viewOf(boxes: readonly Rect[]): Rect {
  if (boxes.length === 0) return { x: 0, y: 0, width: 2 * MARGIN, height: 2 * MARGIN };
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y, width, height } of boxes) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + width);
    bottom = Math.max(bottom, y + height);
  }
  return {
    x: left - MARGIN,
    y: top - MARGIN,
    width: right - left + 2 * MARGIN,
    height: bottom - top + 2 * MARGIN,
  };
}

/** The text cut to a width, as `text-overflow: ellipsis` does. */
function cut(value: string, width: number): string {
  const line = value.replace(/\s+/g, ' ');
  if (textSize(line).width <= width) return line;
  const characters = Array.from(line);
  const fitting = Math.max(0, Math.floor(width / textSize('x').width) - 1);
  return `${characters.slice(0, fitting).join('').trimEnd()}…`;
}

function packageBox(p: Package, box: Rect, theme: SvgTheme): Drawn {
  const { x, y, width, height } = box;
  const room = width - 2 * CARD.paddingX;
  const name = cut(p.name, room);
  const rest = room - textSize(name).width - CARD.paddingX;
  // A layer that only repeats the name says nothing.
  const told = p.layer && p.layer.toLowerCase() !== p.name.toLowerCase() ? p.layer : '';
  const layer = told && rest >= textSize('xxxx').width ? cut(told, rest) : '';
  const parts = [
    `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${RADIUS}" fill="${theme.muted}" fill-opacity="0.06" stroke="${theme.border}"/>`,
    textElement(name, x + CARD.paddingX, y + 16, { size: 13, weight: 600, fill: theme.text }),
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
  return { svg: `<g>${parts.join('')}</g>`, box };
}

/** A card like those of Ariadne: an accent bar, the head, then the parts with lines between. */
function classCard(c: Class, box: Rect, theme: SvgTheme): Drawn {
  const { x, y, width, height } = box;
  const right = x + width;
  const parts = [
    `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${RADIUS}" fill="${theme.card}" stroke="${theme.border}"/>`,
    // Along the top edge, following the rounded corners.
    `<path d="M${num(x)} ${num(y + RADIUS)}Q${num(x)} ${num(y)} ${num(x + RADIUS)} ${num(y)}H${num(right - RADIUS)}Q${num(right)} ${num(y)} ${num(right)} ${num(y + RADIUS)}V${num(y + ACCENT)}H${num(x)}Z" fill="${accentColor(c.color, theme)}"/>`,
  ];

  let top = y;
  for (const { part, texts } of classCompartments(c)) {
    if (part !== 'head') {
      parts.push(`<path d="M${num(x)} ${num(top)}H${num(right)}" stroke="${theme.border}"/>`);
    }
    let line = top + CARD.paddingY;
    texts.forEach((value, index) => {
      const isName = part === 'head' && index === texts.length - 1;
      const style: TextStyle = isName
        ? { size: 13, weight: 700, italic: c.abstract, fill: theme.text }
        : part === 'head'
          ? { size: 11, fill: theme.muted }
          : { size: 12, fill: part === 'notes' ? theme.muted : theme.text };
      for (const row of value.split('\n')) {
        parts.push(textElement(row, x + CARD.paddingX, line + CARD.line / 2, style));
        line += CARD.line;
      }
    });
    top = line + CARD.paddingY;
  }
  return { svg: `<g>${parts.join('')}</g>`, box };
}

function relationLine(
  { kind }: Relation,
  points: readonly Point[],
  theme: SvgTheme,
  prefix: string,
): Drawn {
  const { start, end, dashed } = CLASS_RELATION_STYLES[kind];
  const marker = (place: 'start' | 'end', name: string | undefined) =>
    name ? ` marker-${place}="url(#${escapeXml(prefix)}uml-${name})"` : '';
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return {
    svg:
      `<path d="${roundedPath(points, CORNER)}" fill="none" stroke="${theme.muted}" stroke-width="1.5"` +
      `${dashed ? ' stroke-dasharray="6 4"' : ''}${marker('start', start)}${marker('end', end)}/>`,
    box: {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    },
  };
}

/** Room for the marker of each end and for the corner before it. */
function straightEnds({ kind }: Relation): Ends {
  const { start, end } = CLASS_RELATION_STYLES[kind];
  const room = (name: typeof start) => (name ? CLASS_MARKERS[name].width + CORNER : CORNER);
  return { start: room(start), end: room(end) };
}

/** A place for a text: the point it is anchored at and the room it takes there. */
interface Place {
  readonly x: number;
  readonly y: number;
  readonly anchor?: 'middle' | 'end';
  readonly box: Rect;
}

function placeAt(x: number, y: number, size: Size, anchor?: 'middle' | 'end'): Place {
  const left = anchor === 'middle' ? x - size.width / 2 : anchor === 'end' ? x - size.width : x;
  return { x, y, anchor, box: { x: left, y: y - size.height / 2, ...size } };
}

/** Places above, below, left and right of a point, the nearest first. */
function placesAround({ x, y }: Point, size: Size): Place[] {
  const places: Place[] = [];
  for (let gap = STEP; gap <= REACH; gap += STEP) {
    const up = size.height / 2 + gap;
    const aside = size.width / 2 + gap;
    for (const [dx, dy] of [
      [0, -up],
      [0, up],
      [-aside, 0],
      [aside, 0],
    ] as const) {
      places.push(placeAt(x + dx, y + dy, size, 'middle'));
    }
  }
  return places;
}

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * The first place clear of `taken` and of the lines; else the first one clear of `taken`; else the
 * first one.
 */
function freeOf(places: readonly Place[], taken: readonly Rect[], lines: readonly Rect[]): Place {
  const clear = (rects: readonly Rect[]) => (place: Place) =>
    !rects.some((rect) => overlaps(place.box, rect));
  return places.find(clear([...taken, ...lines])) ?? places.find(clear(taken)) ?? places[0]!;
}

/**
 * The multiplicities beside the ends of the lines and the labels in their middle, clear of the cards
 * and of each other.
 */
function relationTexts(
  routed: readonly { relation: Relation; points: readonly Point[] }[],
  cards: readonly Rect[],
  theme: SvgTheme,
): Drawn[] {
  const segments = routed.flatMap(({ points }) =>
    points.slice(1).map((b, i) => {
      const a = points[i]!;
      return {
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        width: Math.abs(a.x - b.x),
        height: Math.abs(a.y - b.y),
      };
    }),
  );
  const taken = [...cards];
  const texts: Drawn[] = [];

  // First, as they have to stay at their ends.
  for (const { relation, points } of routed) {
    const { multiplicity } = relation;
    const last = points.length - 1;
    for (const [value, end, next] of [
      [multiplicity?.from, points[0]!, points[1]!],
      [multiplicity?.to, points[last]!, points[last - 1]!],
    ] as const) {
      if (!value) continue;
      const line = value.replace(/\s+/g, ' ');
      const place = freeOf(besideEnd(textSize(line), end, next), taken, segments);
      taken.push(place.box);
      texts.push({
        svg: textElement(line, place.x, place.y, {
          size: 11,
          fill: theme.muted,
          anchor: place.anchor,
        }),
        box: place.box,
      });
    }
  }

  for (const { relation, points } of routed) {
    const { label } = relation;
    if (!label) continue;
    const size = textSize(label);
    const middle = middleOf(points);
    const onLine = placeAt(middle.x, middle.y, size, 'middle');
    const { x, y, width, height } = onLine.box;
    const wide = {
      x: x - VISIBLE,
      y: y - VISIBLE,
      width: width + 2 * VISIBLE,
      height: height + 2 * VISIBLE,
    };
    // In the middle of the line only when both ends of the line still show.
    const hides = [points[0]!, points[points.length - 1]!].some((end) =>
      overlaps(wide, { ...end, width: 0, height: 0 }),
    );
    const place =
      !hides && !taken.some((rect) => overlaps(onLine.box, rect))
        ? onLine
        : freeOf(placesAround(middle, size), taken, segments);
    taken.push(place.box);
    const { box } = place;
    const rows = label.split('\n').map((row, index) =>
      textElement(row, place.x, box.y + (index + 0.5) * CARD.line, {
        size: 12,
        fill: theme.text,
        anchor: 'middle',
      }),
    );
    texts.push({
      svg: `<g><rect x="${num(box.x)}" y="${num(box.y)}" width="${num(box.width)}" height="${num(box.height)}" rx="4" fill="${theme.background}"/>${rows.join('')}</g>`,
      box,
    });
  }
  return texts;
}

/**
 * Places for a multiplicity: past the marker, to the right of a vertical line and above a horizontal
 * one; then on the other side or nearer to the end, then anywhere around it.
 */
function besideEnd(size: Size, end: Point, next: Point): Place[] {
  const upright = end.x === next.x;
  const away = Math.sign(upright ? next.y - end.y : next.x - end.x) || 1;
  const places = upright
    ? [
        placeAt(end.x + 10, end.y + away * 14, size),
        placeAt(end.x - 10, end.y + away * 14, size, 'end'),
      ]
    : [20, 4].flatMap((along) =>
        [-11, 11].map((aside) =>
          placeAt(end.x + away * along, end.y + aside, size, away < 0 ? 'end' : undefined),
        ),
      );
  return [...places, ...placesAround(end, size)];
}

/** The point halfway along a line. */
function middleOf(points: readonly Point[]): Point {
  let rest = points.slice(1).reduce((sum, point, i) => sum + distance(points[i]!, point), 0) / 2;
  for (let i = 1; i < points.length; i++) {
    const length = distance(points[i - 1]!, points[i]!);
    if (rest <= length) return toward(points[i - 1]!, points[i]!, rest);
    rest -= length;
  }
  return points[0]!;
}
