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
import { type Drawn, FADED } from '../comparison';
import { accentColor } from '../svg/accent';
import { cut, viewOf } from '../svg/frame';
import { num, rectElement, textElement, textLines } from '../svg/markup';
import type { SvgTheme } from '../svg/theme';
import { NOTE, noteRows } from './layout';

/** What a kind draws before everything else, and what it draws after. */
export interface DrawnAnnotations {
  readonly behind: readonly Drawn[];
  readonly front: readonly Drawn[];
}

/**
 * The frames, larger ones first, and the lines of the notes with the notes over them, at the places of the layout.
 * `faded` is for a comparison, in which they carry no mark.
 */
export function drawAnnotations(
  annotations: readonly Annotation[],
  { frames, notes, lines }: AnnotationLayout,
  theme: SvgTheme,
  faded = false,
): DrawnAnnotations {
  const open = faded ? `<g opacity="${FADED}">` : '<g>';
  const behind = annotations.flatMap((annotation) => {
    const place = annotation.type === 'frame' && frames.get(annotation.id);
    if (!place) return [];
    return [{ svg: `${open}${frame(annotation, place, theme)}</g>`, box: place.box }];
  });
  const area = ({ box }: Drawn) => box.width * box.height;
  const cards: Drawn[] = [];
  const connectors: Drawn[] = [];
  for (const annotation of annotations) {
    const box = annotation.type === 'note' && notes.get(annotation.id);
    if (!box) continue;
    cards.push({ svg: `${open}${card(annotation, box, theme)}</g>`, box });
    const line = lines.get(annotation.id);
    if (!line) continue;
    connectors.push({
      svg: `${open}${lineOf(line, annotation, theme)}</g>`,
      box: viewOf(line.map((point) => ({ ...point, width: 0, height: 0 }))),
    });
  }
  return { behind: behind.sort((a, b) => area(b) - area(a)), front: [...connectors, ...cards] };
}

/** How many notes and frames the picture shows, as a sentence; `undefined` for none. */
export const annotationSentence = ({ frames, notes }: AnnotationLayout): string | undefined =>
  sentence([count(notes.size, 'note'), count(frames.size, 'frame')], '');

function frame(
  { name, color }: FrameAnnotation,
  { box, name: room }: FramePlace,
  theme: SvgTheme,
): string {
  const accent = accentColor(color, theme);
  const border = rectElement(
    box,
    8,
    `fill="${accent}" fill-opacity="0.06" stroke="${accent}" stroke-width="1.5"`,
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

function card(note: NoteAnnotation, box: Rect, theme: SvgTheme): string {
  const accent = accentColor(note.color, theme);
  const { x, y } = box;
  return (
    rectElement(box, 4, `fill="${theme.card}" stroke="${accent}"`) +
    textLines(noteRows(note).join('\n'), x + NOTE.paddingX, y + NOTE.paddingY, NOTE.line, {
      size: 12,
      fill: theme.text,
    })
  );
}

const lineOf = ([from, to]: readonly Point[], { color }: NoteAnnotation, theme: SvgTheme) =>
  `<path d="M${num(from!.x)} ${num(from!.y)}L${num(to!.x)} ${num(to!.y)}" fill="none" stroke="${accentColor(color, theme)}" stroke-dasharray="4 3"/>`;
