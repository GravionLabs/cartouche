// Which notes and frames (ADR 0975) go with a part of a diagram that is copied, cut, pasted or drawn
// alone: the same rule for every kind, which only says what it takes of its own elements.

import { newId } from './annotation-edits';
import type { Annotation, AnnotationSupport, NoteAnnotation } from './annotations';
import { placesFor, unionRects } from './arrange';
import type { Point, Rect } from './point';

type Rects = ReadonlyMap<string, Rect>;

/** The selected ids with the elements of the selected frames, as a frame is copied with them. */
export function framedIds<T>(
  support: AnnotationSupport<T>,
  model: T,
  ids: readonly string[],
): readonly string[] {
  const framed = support
    .list(model)
    .flatMap((annotation) =>
      annotation.type === 'frame' && ids.includes(annotation.id) ? annotation.around : [],
    );
  return framed.length > 0 ? [...new Set([...ids, ...framed])] : ids;
}

/** What is taken of a diagram. */
export interface TakenElements {
  /** The ids that are selected, those of notes and frames among them. */
  readonly selected: readonly string[];
  /** The ids of all elements and lines that are taken. */
  readonly taken: Iterable<string>;
  /** Where the diagram draws its elements, notes and frames. */
  readonly places: Rects;
}

/**
 * The notes and frames that go with the taken elements: the notes that lead to one of them, and the
 * frames whose elements are all taken. A selected frame goes with those of its elements that are
 * taken. A selected note whose element is not taken goes without its line, at the place it is drawn
 * at, unless the kind has linked notes only.
 */
export function copiedAnnotations<T>(
  support: AnnotationSupport<T>,
  model: T,
  { selected, taken, places }: TakenElements,
): readonly Annotation[] {
  const all = support.list(model);
  if (all.length === 0) return all;
  const chosen = new Set(selected);
  const copied = new Set(taken);
  const known = new Set(support.targets(model));
  return all.flatMap((annotation): Annotation[] => {
    const isChosen = chosen.has(annotation.id);
    if (annotation.type === 'note') {
      if (annotation.to !== undefined && copied.has(annotation.to)) return [annotation];
      if (!isChosen || support.linkedNotesOnly) return [];
      const { to: _, ...free } = annotation;
      return [placed(free, places)];
    }
    const around = annotation.around.filter((id) => copied.has(id));
    // A name that is no element is none that is missing.
    const isWhole = annotation.around.every((id) => copied.has(id) || !known.has(id));
    return around.length > 0 && (isWhole || isChosen) ? [{ ...annotation, around }] : [];
  });
}

/** {@link copiedAnnotations} for a part that is drawn alone: every note stands where it is drawn. */
export function partAnnotations<T>(
  support: AnnotationSupport<T>,
  model: T,
  part: TakenElements,
): readonly Annotation[] {
  return copiedAnnotations(support, model, part).map((annotation) =>
    annotation.type === 'note' && !support.linkedNotesOnly
      ? placed(annotation, part.places)
      : annotation,
  );
}

/**
 * `after`, which is `before` without the elements that were cut, also without the notes and frames
 * among `copied` that went with them: those that are selected, and those that have no element left.
 * One about an element that was only copied, as others need it, stays.
 */
export function cutAnnotations<T>(
  support: AnnotationSupport<T>,
  before: T,
  after: T,
  {
    copied,
    selected,
  }: { readonly copied: readonly string[]; readonly selected: readonly string[] },
): T {
  if (copied.length === 0) return after;
  const left = new Set(support.targets(after));
  const cut = new Set(
    support.list(before).flatMap((annotation) => {
      if (!copied.includes(annotation.id)) return [];
      const named = annotation.type === 'note' ? [annotation.to] : annotation.around;
      const stays = named.some((id) => id !== undefined && left.has(id));
      return stays && !selected.includes(annotation.id) ? [] : [annotation.id];
    }),
  );
  const all = support.list(after);
  const rest = all.filter(({ id }) => !cut.has(id));
  return rest.length === all.length ? after : support.replace(after, rest);
}

/** How the elements of a copy were pasted. */
export interface PastedElements {
  /** The new id of each element and line that was added, by its id in the copy; elements first. */
  readonly idOf: ReadonlyMap<string, string>;
  /** Where the copy draws its elements and notes. */
  readonly from: Rects;
  /** Where the diagram with the added elements draws its own; notes that are there among them. */
  readonly to: Rects;
  /** What free notes that are pasted without any element must not cover. */
  readonly obstacles?: readonly Rect[];
  /** Where these go when the diagram does not have their originals. */
  readonly middle?: Point | undefined;
}

/**
 * The model, which has the pasted elements already, with the notes and frames of the copy under new
 * ids; `added` are these. They name the pasted elements: a note whose element was not pasted is left
 * out, as is a frame without any that was.
 *
 * A note with a position stands as far from its element as in the copy, and a free one as far from
 * the first element. Free notes alone go beside their originals, or else around `middle`.
 */
export function pastedAnnotations<T>(
  support: AnnotationSupport<T>,
  model: T,
  annotations: readonly Annotation[],
  pasted: PastedElements,
): { readonly model: T; readonly added: readonly Annotation[] } {
  const { idOf, from, to } = pasted;
  const shiftOf = (id: string): Point | undefined => {
    const [a, b] = [from.get(id), to.get(idOf.get(id)!)];
    return a && b && { x: b.x - a.x, y: b.y - a.y };
  };
  const [first] = idOf.keys();
  const free = (first === undefined
    ? shiftOfFree(support.list(model), annotations, pasted)
    : shiftOf(first)) ?? { x: 0, y: 0 };

  let next = model;
  const added: Annotation[] = [];
  for (const annotation of annotations) {
    const renewed = renewedAnnotation(annotation);
    if (!renewed) continue;
    const own = { ...renewed, id: newId(support, next, annotation.type) };
    next = support.replace(next, [...support.list(next), own]);
    added.push(own);
  }
  return { model: next, added };

  function renewedAnnotation(annotation: Annotation): Annotation | undefined {
    if (annotation.type === 'frame') {
      const around = annotation.around.flatMap((id) => idOf.get(id) ?? []);
      return around.length > 0 ? { ...annotation, around } : undefined;
    }
    const target = annotation.to === undefined ? undefined : idOf.get(annotation.to);
    if (annotation.to !== undefined && target === undefined) return undefined;
    const { position } = annotation;
    const by = (annotation.to === undefined ? undefined : shiftOf(annotation.to)) ?? free;
    return {
      ...annotation,
      ...(target !== undefined && { to: target }),
      ...(position && { position: { x: position.x + by.x, y: position.y + by.y } }),
    };
  }
}

/** How far the free notes of a copy without elements move, all by the same. */
function shiftOfFree(
  present: readonly Annotation[],
  annotations: readonly Annotation[],
  { from, to, obstacles = [], middle }: PastedElements,
): Point | undefined {
  const free = annotations.filter(
    (annotation): annotation is NoteAnnotation =>
      annotation.type === 'note' && annotation.to === undefined,
  );
  const rects = free.flatMap(({ id }) => from.get(id) ?? []);
  if (rects.length === 0) return undefined;
  const originals = free.flatMap(({ id, text }) => {
    const isThere = present.some((a) => a.type === 'note' && a.id === id && a.text === text);
    return (isThere && to.get(id)) || [];
  });
  const block = unionRects(rects);
  const [place] = placesFor(
    block,
    obstacles,
    originals.length > 0 ? unionRects(originals) : undefined,
    middle,
  );
  return { x: place!.x - block.x, y: place!.y - block.y };
}

/** The note at the place it is drawn at. */
function placed(note: NoteAnnotation, places: Rects): NoteAnnotation {
  const place = places.get(note.id);
  return place ? { ...note, position: { x: place.x, y: place.y } } : note;
}
