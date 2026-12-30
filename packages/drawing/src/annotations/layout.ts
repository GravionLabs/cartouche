// Where the notes and frames of a diagram go (ADR 0975), for every kind: from the places of what is
// drawn, which are given and stay, to the places of the annotations.

import {
  type Annotation,
  type AnnotationLayout,
  type FrameAnnotation,
  type FramePlace,
  type NoteAnnotation,
  type Point,
  type Rect,
  roundPoint,
  type Size,
  unionRects,
} from '@gravionlabs/cartouche-format';
import { freeOf, type Place, pointAlong, segmentIndex } from '../route/labels';
import { RectIndex } from '../route/rect-index';
import { textSize, wrapText } from '../text';

/** The measures of a note, for whoever draws it. */
export const NOTE = {
  line: textSize('x').height,
  paddingX: 10,
  paddingY: 6,
  /** The most characters of a row. */
  length: 28,
} as const;

/** The measures of a frame, for whoever draws it. */
export const FRAME = {
  /** Between the border and what the frame encloses: it runs below the name of a package around it. */
  padding: 10,
  /** The same on the side where its name stands. */
  head: 28,
} as const;

/** Between a note and what it stands beside, and in which steps it moves on when that is taken. */
const GAP = 24;
const STEP = 12;
/** How far from its element a note is looked a place for. */
const REACH = 360;
/** How far apart the places along one side of an element are, and how many there are at most. */
const ALONG = 40;
const MOST_ALONG = 12;
/** How many places along each border of a frame its name is tried at, at most. */
const MOST_NAMES = 40;
/** The least width of a row of notes below the diagram. */
const ROW = 480;

/** What a kind has drawn, for its annotations to be placed around. */
export interface AnnotatedDrawing {
  /** The room of each element a note or frame may name, by its id, with the texts of a line. */
  readonly boxes: ReadonlyMap<string, Rect>;
  /** Those of the elements that are lines, by their id. */
  readonly lines: ReadonlyMap<string, readonly Point[]>;
  /** Further lines, which no note or frame may name; a note crosses them only where it must. */
  readonly otherLines?: readonly (readonly Point[])[];
  /** What no note may cover when it is placed automatically: cards, names and labels. */
  readonly taken: readonly Rect[];
}

/** What a kind with lines between its elements has drawn. */
export interface LinkedDrawing {
  /** The room of each element and line, by its id. */
  readonly elements: ReadonlyMap<string, Rect>;
  readonly routes: ReadonlyMap<string, readonly Point[]>;
  readonly labels: readonly { readonly linkId: string; readonly box: Rect }[];
  /** The ids of the elements that are no lines. */
  readonly ids: readonly string[];
  /** The height of the heading of an element that others may stand in; `undefined` for a card. */
  readonly headingOf: (id: string) => number | undefined;
}

/**
 * {@link layoutAnnotations} for such a drawing: a line counts with its label, and a note may stand in
 * an element with a heading, but not on the heading. The elements come back with the places of the
 * notes and frames among them; nothing else moves.
 */
export function annotateLinked(
  annotations: readonly Annotation[],
  { elements, routes, labels, ids, headingOf }: LinkedDrawing,
): { elements: Map<string, Rect>; annotations: AnnotationLayout } {
  const boxes = new Map(elements);
  // A line as it is drawn, which the rectangle in `elements` need not be.
  for (const [id, points] of routes) boxes.set(id, unionRects(points.map(asRect)));
  for (const { linkId, box } of labels) boxes.set(linkId, unionRects([boxes.get(linkId)!, box]));
  const placed = layoutAnnotations(annotations, {
    boxes,
    lines: routes,
    taken: [
      ...ids.map((id) => {
        const box = elements.get(id)!;
        const heading = headingOf(id);
        return heading === undefined ? box : { ...box, height: heading };
      }),
      ...labels.map(({ box }) => box),
    ],
  });
  const all = new Map(elements);
  for (const [id, { box }] of placed.frames) all.set(id, box);
  for (const [id, box] of placed.notes) all.set(id, box);
  return { elements: all, annotations: placed };
}

/** The rows of a note as they are drawn. */
export const noteRows = ({ text }: NoteAnnotation): readonly string[] =>
  wrapText(text, NOTE.length);

/**
 * The places of the notes and frames. The same input gives the same places, in whole pixels.
 *
 * A frame encloses its elements, and the frames that lie in it. A note with a position stands there.
 * Any other stands beside its element, or below the diagram when it has none or there is no room; it
 * covers nothing of `taken`, no other note and no name of a frame.
 */
export function layoutAnnotations(
  annotations: readonly Annotation[],
  { boxes, lines, otherLines = [], taken }: AnnotatedDrawing,
): AnnotationLayout {
  const blocked = new RectIndex(taken);
  const frames = placeFrames(
    annotations.filter((annotation) => annotation.type === 'frame'),
    boxes,
    blocked,
  );
  const segments = segmentIndex([...lines.values(), ...otherLines]);

  const all = annotations.filter((annotation) => annotation.type === 'note');
  const places = new Map<string, Rect>();
  const put = (id: string, box: Rect) => {
    places.set(id, box);
    blocked.add(box);
  };
  // First those that cannot give way.
  for (const note of all) {
    if (note.position) put(note.id, { ...roundPoint(note.position), ...noteSize(note) });
  }
  const content = [
    ...boxes.values(),
    ...taken,
    ...otherLines.map((line) => unionRects(line.map(asRect))),
    ...[...frames.values()].map(({ box }) => box),
  ];
  const below: NoteAnnotation[] = [];
  for (const note of all) {
    if (note.position) continue;
    const target = note.to === undefined ? undefined : boxes.get(note.to);
    const line = note.to === undefined ? undefined : lines.get(note.to);
    const box =
      target && placeBeside(line ? pointsOn(line) : [target], noteSize(note), blocked, segments);
    if (!box) {
      below.push(note);
      continue;
    }
    put(note.id, box);
    content.push(box);
  }
  placeBelow(below, content, blocked, put);

  // In the order of the file, whatever was placed first.
  const notes = new Map(all.map(({ id }) => [id, places.get(id)!]));
  const connectors = new Map<string, readonly Point[]>();
  for (const { id, to } of all) {
    const target = to === undefined ? undefined : boxes.get(to);
    if (!target) continue;
    const note = notes.get(id)!;
    const line = lines.get(to!);
    const points = connector(note, line ? nearestOn(line, middleOf(note)) : target);
    if (points) connectors.set(id, points);
  }
  return { frames, notes, lines: connectors };
}

function noteSize(note: NoteAnnotation): Size {
  const { width, height } = textSize(noteRows(note).join('\n'));
  return { width: width + 2 * NOTE.paddingX, height: height + 2 * NOTE.paddingY };
}

/** Each frame with a known element, in the order of the file; `taken` gets their names. */
function placeFrames(
  frames: readonly FrameAnnotation[],
  boxes: ReadonlyMap<string, Rect>,
  taken: RectIndex,
): ReadonlyMap<string, FramePlace> {
  const known = frames.flatMap(({ id, name, around }) => {
    const elements = [...new Set(around)].flatMap((element) => boxes.get(element) ?? []);
    if (elements.length === 0) return [];
    return [{ id, name, count: elements.length, inside: unionRects(elements) }];
  });
  const area = ({ inside }: (typeof known)[number]) => inside.width * inside.height;
  // The inner ones first. Of two around the same room the one with more elements is the outer one,
  // then the one that comes first in the file.
  const inwards = known
    .map((frame, index) => ({ ...frame, index }))
    .sort((a, b) => area(a) - area(b) || a.count - b.count || b.index - a.index);

  const placed = new Map<string, FramePlace>();
  inwards.forEach(({ id, name, inside }, i) => {
    const held = inwards
      .slice(0, i)
      .flatMap((inner) => (encloses(inside, inner.inside) ? [placed.get(inner.id)!.box] : []));
    const place = framePlace(unionRects([inside, ...held]), name, taken);
    placed.set(id, place);
    if (place.name) taken.add(place.name);
  });
  return new Map(known.map(({ id }) => [id, placed.get(id)!]));
}

/**
 * The frame around a room, its name above, or below where something stands above, such as the name
 * of the package that the elements lie in. Where both ends of it are taken, it moves along the border.
 */
function framePlace(inside: Rect, name: string | undefined, taken: RectIndex): FramePlace {
  const { padding, head } = FRAME;
  const x = Math.floor(inside.x) - padding;
  const width = Math.ceil(inside.x + inside.width) + padding - x;
  const top = Math.floor(inside.y);
  const bottom = Math.ceil(inside.y + inside.height);
  if (!name) {
    const y = top - padding;
    return { box: { x, y, width, height: bottom + padding - y } };
  }
  const size = textSize(name.replace(/\s+/g, ' '));
  const nameWidth = Math.min(size.width, width - 2 * padding);
  const nameAt = (isUnder: boolean, by: number) => ({
    isUnder,
    box: {
      x: x + padding + by,
      y: (isUnder ? bottom : top - head) + (head - size.height) / 2,
      width: nameWidth,
      height: size.height,
    },
  });
  const places = [nameAt(false, 0), nameAt(true, 0)];
  // A frame can be of any width.
  const slack = width - 2 * padding - nameWidth;
  const steps = Math.min(MOST_NAMES, Math.floor(slack / STEP));
  for (const isUnder of [false, true]) {
    for (let i = 1; i <= steps; i++) places.push(nameAt(isUnder, Math.round((slack * i) / steps)));
  }
  const { isUnder, box } = places.find((place) => !taken.overlaps(place.box)) ?? places[0]!;
  const y = top - (isUnder ? padding : head);
  const height = bottom + (isUnder ? head : padding) - y;
  return { box: { x, y, width, height }, name: box };
}

/** Where a note about a line may be: at its middle, else towards its ends. */
function pointsOn(line: readonly Point[]): Rect[] {
  return [0.5, 0.25, 0.75].map((share) => ({ ...pointAlong(line, share), width: 0, height: 0 }));
}

/**
 * The nearest free place beside one of the targets: to the right, left, below or above. One whose
 * line runs through nothing goes first, however far it is.
 */
function placeBeside(
  targets: readonly Rect[],
  size: Size,
  taken: RectIndex,
  segments: RectIndex,
): Rect | undefined {
  const places: Place[] = [];
  const open: Place[] = [];
  for (let gap = GAP; gap <= REACH; gap += STEP) {
    for (const target of targets) {
      const { x, y, width, height } = target;
      const rows = along(y, height, size.height);
      const columns = along(x, width, size.width);
      const corners = [
        ...rows.map((top) => ({ x: x + width + gap, y: top })),
        ...rows.map((top) => ({ x: x - gap - size.width, y: top })),
        ...columns.map((left) => ({ x: left, y: y + height + gap })),
        ...columns.map((left) => ({ x: left, y: y - gap - size.height })),
      ];
      for (const corner of corners) {
        const at = roundPoint(corner);
        const box = { ...at, ...size };
        const place = { ...at, box };
        places.push(place);
        const line = connector(box, target);
        if (line && !taken.overlaps(unionRects(line.map(asRect)))) open.push(place);
      }
    }
  }
  return (freeOf(open, taken, segments) ?? freeOf(places, taken, segments))?.box;
}

/** Where a note of this length may start along a side: in the middle, then on towards both ends. */
function along(start: number, length: number, note: number): number[] {
  const slack = length - note;
  if (slack <= 0) return [start + slack / 2];
  const half = Math.min(MOST_ALONG / 2, Math.ceil(slack / 2 / ALONG));
  const middle = start + slack / 2;
  const steps = Array.from({ length: half }, (_, i) => (slack / 2) * ((i + 1) / half));
  return [middle, ...steps.flatMap((by) => [middle - by, middle + by])];
}

/** Rows of notes below the content, past what stands there already. */
function placeBelow(
  notes: readonly NoteAnnotation[],
  content: readonly Rect[],
  taken: RectIndex,
  put: (id: string, box: Rect) => void,
): void {
  const all = content.length > 0 ? unionRects(content) : undefined;
  const left = Math.round(all?.x ?? 0);
  const end = left + Math.max(ROW, all?.width ?? 0);
  let x = left;
  let y = all ? Math.ceil(all.y + all.height) + GAP : 0;
  /** The lower end of the row so far. */
  let low = y;
  for (const note of notes) {
    const size = noteSize(note);
    for (;;) {
      if (x > left && x + size.width > end) {
        x = left;
        y = low + GAP;
        low = y;
      }
      const box = { x, y, ...size };
      const inWay = new Set<Rect>();
      taken.collect(box, inWay);
      if (inWay.size === 0) {
        put(note.id, box);
        low = Math.max(low, y + size.height);
        x += size.width + GAP;
        break;
      }
      const past = unionRects([...inWay]);
      low = Math.max(low, Math.ceil(past.y + past.height));
      x = Math.ceil(past.x + past.width) + GAP;
    }
  }
}

/**
 * The straight line from the border of a note to that of a box, upright or level where they face each
 * other; none when they overlap.
 */
function connector(note: Rect, box: Rect): readonly Point[] | undefined {
  const across = between(note.x, note.width, box.x, box.width);
  const down = between(note.y, note.height, box.y, box.height);
  const [from, to] = [
    { x: across[0], y: down[0] },
    { x: across[1], y: down[1] },
  ];
  return from.x === to.x && from.y === to.y ? undefined : [from, to];
}

/** The nearest ends of two spans, or the middle of what they share, twice. */
function between(a: number, aLength: number, b: number, bLength: number): [number, number] {
  if (a + aLength < b) return [a + aLength, b];
  if (b + bLength < a) return [a, b + bLength];
  const middle = (Math.max(a, b) + Math.min(a + aLength, b + bLength)) / 2;
  return [middle, middle];
}

const asRect = ({ x, y }: Point): Rect => ({ x, y, width: 0, height: 0 });
const middleOf = ({ x, y, width, height }: Rect): Point => ({
  x: x + width / 2,
  y: y + height / 2,
});
const encloses = (outer: Rect, inner: Rect): boolean =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

/** The point of a line that is nearest to another one, as a box without extent. */
function nearestOn(line: readonly Point[], { x, y }: Point): Rect {
  let best = line[0]!;
  let least = Infinity;
  line.slice(1).forEach((b, i) => {
    const a = line[i]!;
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const share = ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1);
    const by = Math.min(1, Math.max(0, share));
    const point = { x: a.x + by * dx, y: a.y + by * dy };
    const away = Math.hypot(point.x - x, point.y - y);
    if (away < least) [best, least] = [point, away];
  });
  return asRect(best);
}
