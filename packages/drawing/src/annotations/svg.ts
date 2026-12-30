// The notes and frames of a diagram as SVG, for every kind: a frame is a colored border, a note a small
// card with a line to its element.

import type {
  Annotation,
  AnnotationLayout,
  FrameAnnotation,
  FramePlace,
  NoteAnnotation,
  Point,
  Rect,
} from '@gravionlabs/cartouche-format';
import { count, sentence } from '../alternative';
import { type Drawn, FADED, type Paint, REMOVED_DASH } from '../comparison';
import { marked } from '../nested/paint';
import { accentColor } from '../svg/accent';
import { cut, viewOf } from '../svg/frame';
import { num, rectElement, textElement, textLines } from '../svg/markup';
import type { SvgTheme } from '../svg/theme';
import { NOTE, noteRows } from './layout';

const FRAME_RADIUS = 8;
const NOTE_RADIUS = 4;

/** What a kind draws before everything else, and what it draws after. */
export interface DrawnAnnotations {
  readonly behind: readonly Drawn[];
  readonly front: readonly Drawn[];
}

/**
 * The frames, larger ones first, and the lines of the notes with the notes over them, at the places of the layout.
 * With the `paint` of a comparison those it marks have its border, sign and color, and the rest is faded.
 */
export function drawAnnotations(
  annotations: readonly Annotation[],
  { frames, notes, lines }: AnnotationLayout,
  theme: SvgTheme,
  paint?: Paint,
): DrawnAnnotations {
  const open = (annotation: Annotation) =>
    paint && !paint.marks.get(annotation) ? `<g opacity="${FADED}">` : '<g>';
  /** What is drawn of one, with its mark. */
  const drawn = (annotation: Annotation, svg: string, box: Rect, radius: number): Drawn => {
    const mark = paint?.marks.get(annotation);
    const sign = mark && marked(mark, box, radius, theme, paint!);
    return { svg: `${open(annotation)}${svg}${sign?.svg ?? ''}</g>`, box: sign?.box ?? box };
  };
  /** The color of its own border, which would show between the dashes of a mark. */
  const strokeOf = (annotation: Annotation) =>
    paint?.marks.get(annotation) ? 'none' : accentColor(annotation.color, theme);
  const behind = annotations.flatMap((annotation) => {
    const place = annotation.type === 'frame' && frames.get(annotation.id);
    if (!place) return [];
    const { width, height } = place.box;
    const svg = frame(annotation, place, theme, strokeOf(annotation));
    return [{ area: width * height, drawn: drawn(annotation, svg, place.box, FRAME_RADIUS) }];
  });
  const cards: Drawn[] = [];
  const connectors: Drawn[] = [];
  for (const annotation of annotations) {
    const box = annotation.type === 'note' && notes.get(annotation.id);
    if (!box) continue;
    cards.push(
      drawn(annotation, card(annotation, box, theme, strokeOf(annotation)), box, NOTE_RADIUS),
    );
    const line = lines.get(annotation.id);
    if (!line) continue;
    connectors.push({
      svg: `${open(annotation)}${lineOf(line, annotation, theme, paint)}</g>`,
      box: viewOf(line.map((point) => ({ ...point, width: 0, height: 0 }))),
    });
  }
  return {
    behind: behind.sort((a, b) => b.area - a.area).map((frame) => frame.drawn),
    front: [...connectors, ...cards],
  };
}

/**
 * How many notes and frames the picture shows, as a sentence; `undefined` for none. Those that the
 * `paint` of a comparison marks as removed are not counted: it describes the new state.
 */
export function annotationSentence(
  annotations: readonly Annotation[],
  { frames, notes }: AnnotationLayout,
  paint?: Paint,
): string | undefined {
  const shown = annotations.filter((annotation) => paint?.marks.get(annotation) !== 'removed');
  const among = (places: ReadonlyMap<string, unknown>) =>
    shown.filter(({ id }) => places.has(id)).length;
  return sentence([count(among(notes), 'note'), count(among(frames), 'frame')], '');
}

function frame(
  { name, color }: FrameAnnotation,
  { box, name: room }: FramePlace,
  theme: SvgTheme,
  stroke: string,
): string {
  const accent = accentColor(color, theme);
  const border = rectElement(
    box,
    FRAME_RADIUS,
    `fill="${accent}" fill-opacity="0.06" stroke="${stroke}" stroke-width="1.5"`,
  );
  if (!name || !room) return border;
  return (
    border +
    textElement(cut(name, room.width), room.x, room.y + room.height / 2, {
      size: 13,
      weight: 600,
      fill: theme.text,
    })
  );
}

function card(note: NoteAnnotation, box: Rect, theme: SvgTheme, stroke: string): string {
  const { x, y } = box;
  return (
    rectElement(box, NOTE_RADIUS, `fill="${theme.card}" stroke="${stroke}"`) +
    textLines(noteRows(note).join('\n'), x + NOTE.paddingX, y + NOTE.paddingY, NOTE.line, {
      size: 12,
      fill: theme.text,
    })
  );
}

function lineOf(
  [from, to]: readonly Point[],
  note: NoteAnnotation,
  theme: SvgTheme,
  paint?: Paint,
): string {
  const mark = paint?.marks.get(note);
  const color = mark ? paint!.colors[mark] : accentColor(note.color, theme);
  const dash = mark === 'removed' ? REMOVED_DASH : '4 3';
  return `<path d="M${num(from!.x)} ${num(from!.y)}L${num(to!.x)} ${num(to!.y)}" fill="none" stroke="${color}" stroke-dasharray="${dash}"/>`;
}
