// The notes and frames of a diagram (ADR 0975) as the canvas draws them, for every kind: the places
// come from the layout of the kind, the texts and names from its model.
import type {
  Annotation,
  AnnotationLayout,
  AnnotationSupport,
  Rect,
} from '@gravionlabs/cartouche-format';
import { accentOf } from './accent';
import type { CanvasGroup, CanvasMove, CanvasNode, CanvasPoint } from './canvas-model';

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
  /** The ids of its elements, each once. */
  readonly around: readonly string[];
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
      const elements = [...new Set(around)];
      const held = elements.flatMap(nameOf);
      if (!place || held.length === 0) continue;
      const { box, name: room } = place;
      frames.push({
        id,
        label: `Frame ${name ? `${name}, ` : ''}around ${held.join('; ')}`,
        ...placed(box),
        accent,
        ...(name && room && { name: { text: name, ...within(room, box) } }),
        around: elements,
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

/**
 * By the id of each frame, those of its elements that a drag of it takes along: nodes and groups that
 * can be dragged themselves, so no lines and no lanes. A frame without any stays where it is.
 */
export function framedElements(
  { frames }: CanvasAnnotations,
  elements: readonly (CanvasNode | CanvasGroup)[],
): ReadonlyMap<string, readonly string[]> {
  const free = new Set(
    elements.flatMap((element) =>
      element.draggable === false || ('inert' in element && element.inert) ? [] : [element.id],
    ),
  );
  return new Map(frames.map(({ id, around }) => [id, around.filter((name) => free.has(name))]));
}

/**
 * The moves of one gesture without those of the frames in it, whose elements move by the same
 * distance instead. An element that is moved itself, or by another frame, moves once. `framed` is
 * that of {@link framedElements}, and `positions` where everything was drawn before.
 */
export function movesOf(
  moves: readonly CanvasMove[],
  framed: ReadonlyMap<string, readonly string[]>,
  positions: ReadonlyMap<string, CanvasPoint>,
): readonly CanvasMove[] {
  const all = new Map(moves.flatMap((move) => (framed.has(move.id) ? [] : [[move.id, move]])));
  for (const { id, position } of moves) {
    const from = positions.get(id);
    for (const element of framed.get(id) ?? []) {
      const at = positions.get(element);
      if (!from || !at || all.has(element)) continue;
      const to = { x: at.x + position.x - from.x, y: at.y + position.y - from.y };
      all.set(element, { id: element, position: to });
    }
  }
  return [...all.values()];
}

/**
 * What f-flow has to take for the parent of a node or group while `moving` is dragged, where that is
 * not its own one; `null` for none. f-flow keeps a drag inside the box of the parent, so what is
 * dragged by itself has none, except what lies, however deep, in a group that is dragged along. It
 * moves the children of a group with it, so the elements of a dragged frame become its children.
 */
export function dragParents(
  moving: ReadonlySet<string>,
  nodes: readonly CanvasNode[],
  groups: readonly CanvasGroup[],
  framed: ReadonlyMap<string, readonly string[]>,
): ReadonlyMap<string, string | null> {
  const held = new Map<string, string>();
  for (const [frame, elements] of framed) {
    if (!moving.has(frame)) continue;
    for (const id of elements) if (!moving.has(id) && !held.has(id)) held.set(id, frame);
  }
  const parents = new Map([...groups, ...nodes].map((e) => [e.id, e.parentId]));
  const isDragged = (id: string) => moving.has(id) || held.has(id);
  const carried = (element: string) => {
    for (let at = parents.get(element); at !== undefined; at = parents.get(at)) {
      if (isDragged(at)) return true;
    }
    return false;
  };
  const changed = new Map<string, string | null>();
  for (const { id, parentId } of [...nodes, ...groups.filter((group) => isDragged(group.id))]) {
    if (carried(id)) continue;
    const frame = held.get(id);
    if (frame !== undefined) changed.set(id, frame);
    else if (parentId !== undefined) changed.set(id, null);
  }
  return changed;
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
