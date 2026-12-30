// The notes and frames of a diagram (ADR 0975) as the canvas draws them, for every kind: the places
// come from the layout of the kind, the texts and names from its model.
import type {
  Annotation,
  AnnotationLayout,
  AnnotationSupport,
  Rect,
} from '@gravionlabs/cartouche-format';
import { accentOf } from './accent';
import type { CanvasPoint } from './canvas-model';

interface AnnotationBox {
  readonly id: string;
  /** The name for screen readers. */
  readonly label: string;
  readonly position: CanvasPoint;
  readonly size: { readonly width: number; readonly height: number };
  /** Its color as a CSS value. */
  readonly accent: string;
}

/** A colored border around elements. */
export interface CanvasFrame extends AnnotationBox {
  /** Its name with the room for it, from the top left corner of the frame. */
  readonly name?: { readonly text: string } & Rect;
}

/** A small card with a text. */
export interface CanvasNote extends AnnotationBox {
  readonly text: string;
  /** The line to its element, from the top left corner of the note. */
  readonly line?: { readonly from: CanvasPoint; readonly to: CanvasPoint };
}

export interface CanvasAnnotations {
  /** Larger ones first, so that the inner ones are in front. */
  readonly frames: readonly CanvasFrame[];
  readonly notes: readonly CanvasNote[];
}

export const NO_ANNOTATIONS: CanvasAnnotations = { frames: [], notes: [] };

/** What the canvas knows of the elements that notes and frames name. */
interface AnnotatedElements {
  /** By id, the names for screen readers of what is drawn. */
  readonly names: ReadonlyMap<string, string | undefined>;
  /** Whether the diagram has an element with this id, drawn or not. */
  readonly has: (id: string) => boolean;
  /** Whether the view leaves the element out, as in a folded branch. */
  readonly isHidden: (id: string) => boolean;
}

/**
 * The notes and frames at the places of the layout. One without a place is left out, and so is a note
 * whose element is hidden. The name of a frame has only the elements that are seen.
 */
export function annotationBoxes(
  annotations: readonly Annotation[],
  layout: AnnotationLayout,
  { names, has, isHidden }: AnnotatedElements,
): CanvasAnnotations {
  const nameOf = (id: string) => (has(id) && !isHidden(id) ? [names.get(id) ?? id] : []);
  const frames: CanvasFrame[] = [];
  const notes: CanvasNote[] = [];
  for (const annotation of annotations) {
    const { id } = annotation;
    const accent = accentOf(annotation.color);
    if (annotation.type === 'frame') {
      const { name, around } = annotation;
      const place = layout.frames.get(id);
      const held = [...new Set(around)].flatMap(nameOf);
      if (!place || held.length === 0) continue;
      const { box, name: room } = place;
      frames.push({
        id,
        label: `Frame ${name ? `${name}, ` : ''}around ${held.join('; ')}`,
        ...placed(box),
        accent,
        ...(name && room && { name: { text: name, ...within(room, box) } }),
      });
      continue;
    }
    const { text, to } = annotation;
    const box = layout.notes.get(id);
    if (!box || (to !== undefined && isHidden(to))) continue;
    const [target] = to === undefined ? [] : nameOf(to);
    const [from, end] = layout.lines.get(id) ?? [];
    notes.push({
      id,
      label: `Note${target === undefined ? '' : ` on ${target}`}: ${text}`,
      ...placed(box),
      accent,
      // The rows of a note have no empty ones, as in the SVG.
      text: text.replace(/\s*\n\s*/g, '\n').trim(),
      ...(from && end && { line: { from: within(from, box), to: within(end, box) } }),
    });
  }
  const area = ({ size }: CanvasFrame) => size.width * size.height;
  return { frames: frames.sort((a, b) => area(b) - area(a)), notes };
}

/**
 * The notes and frames of a model as {@link annotationBoxes} has them. `drawn` is what else is on the
 * canvas, and `shown` the places of the elements of a view that leaves some out.
 */
export function annotationsOf<T>(
  support: AnnotationSupport<T>,
  model: T,
  layout: AnnotationLayout,
  drawn: readonly { readonly id: string; readonly label?: string }[],
  shown?: ReadonlyMap<string, Rect>,
): CanvasAnnotations {
  const known = new Set(support.targets(model));
  return annotationBoxes(support.list(model), layout, {
    names: new Map(drawn.map(({ id, label }) => [id, label])),
    has: (id) => known.has(id),
    isHidden: (id) => !!shown && known.has(id) && !shown.has(id),
  });
}

/**
 * The notes and frames of a model by what the search finds them by: a note by its text, a frame by its
 * name. A frame around nothing known is not drawn, so it is not found either.
 */
export function annotationTexts<T>(
  support: AnnotationSupport<T>,
  model: T,
): readonly { readonly id: string; readonly texts: readonly string[] }[] {
  const annotations = support.list(model);
  if (annotations.length === 0) return [];
  const known = new Set(support.targets(model));
  return annotations.flatMap((annotation) => {
    if (annotation.type === 'note') return [{ id: annotation.id, texts: [annotation.text] }];
    const { id, name, around } = annotation;
    return name && around.some((element) => known.has(element)) ? [{ id, texts: [name] }] : [];
  });
}

const placed = ({ x, y, width, height }: Rect) => ({
  position: { x, y },
  size: { width, height },
});

/** A place in the coordinates of a box. */
const within = <P extends CanvasPoint>(place: P, { x, y }: Rect): P => ({
  ...place,
  x: place.x - x,
  y: place.y - y,
});
