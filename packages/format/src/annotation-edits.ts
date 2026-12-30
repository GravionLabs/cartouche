// Edits of notes and frames (ADR 0975) for a program that knows no kind: a model in, a model out.
// Only types of the other files: the editor has this in its first bundle, without YAML and the layout.

import type { Annotated, Annotation, AnnotationSupport, NoteAnnotation } from './annotations';
import type { DiagramKind } from './kind';
import type { Point } from './point';

/** The model after adding, with the id of what was added; without an id nothing was, and it is the same. */
export interface AnnotationAdded<T> {
  readonly model: T;
  readonly id?: string;
}

/**
 * Every id that the notes and frames have or name. A new element must not get one of them: it would
 * clash with an annotation, or become the target of one by accident.
 */
export function annotationIds({ annotations = [] }: Annotated): readonly string[] {
  return annotations.flatMap((annotation) =>
    annotation.type === 'note'
      ? [annotation.id, ...(annotation.to === undefined ? [] : [annotation.to])]
      : [annotation.id, ...annotation.around],
  );
}

/**
 * Adds a note, with a line to the element `to` if that is given. Nothing is added for a `to` that the
 * model does not have, nor for a note without one where the kind has linked notes only; there the
 * position is left out.
 */
export function addNote<T>(
  support: AnnotationSupport<T>,
  model: T,
  { text, to, position }: Pick<NoteAnnotation, 'text' | 'to' | 'position'>,
): AnnotationAdded<T> {
  if (to === undefined ? support.linkedNotesOnly : !support.targets(model).includes(to)) {
    return { model };
  }
  return added(support, model, {
    id: newId(support, model, 'note'),
    type: 'note',
    text,
    ...(to !== undefined && { to }),
    ...(position && !support.linkedNotesOnly && { position }),
  });
}

/** Adds a frame around those of `ids` that are elements of the model; nothing when none is. */
export function addFrame<T>(
  support: AnnotationSupport<T>,
  model: T,
  ids: readonly string[],
): AnnotationAdded<T> {
  const known = new Set(support.targets(model));
  const around = [...new Set(ids)].filter((id) => known.has(id));
  if (around.length === 0) return { model };
  return added(support, model, { id: newId(support, model, 'frame'), type: 'frame', around });
}

/** Moves a note to a place; the same model for an id that is no note, or where notes have no place. */
export function placeNote<T>(
  support: AnnotationSupport<T>,
  model: T,
  id: string,
  { x, y }: Point,
): T {
  const all = support.list(model);
  const isNote = all.some((annotation) => annotation.id === id && annotation.type === 'note');
  if (!isNote || support.linkedNotesOnly) return model;
  return support.replace(
    model,
    all.map((annotation) =>
      annotation.id === id && annotation.type === 'note'
        ? { ...annotation, position: { x, y } }
        : annotation,
    ),
  );
}

/** Removes the notes and frames among `ids`; the elements of a frame stay. */
export function removeAnnotations<T>(
  support: AnnotationSupport<T>,
  model: T,
  ids: readonly string[],
): T {
  const all = support.list(model);
  const rest = all.filter(({ id }) => !ids.includes(id));
  return rest.length === all.length ? model : support.replace(model, rest);
}

/**
 * `after`, an edited `before`, without what names an element that the edit has removed: its note stays
 * without a line, or goes where the kind has linked notes only, a frame loses it, and a frame that
 * has no element left goes. An id that `before` did not have either stays as it is.
 */
export function withoutDangling<T>(
  { annotations: support }: Pick<DiagramKind<T>, 'annotations'>,
  before: T,
  after: T,
): T {
  if (!support || before === after) return after;
  const all = support.list(after);
  if (all.length === 0) return after;
  const left = new Set(support.targets(after));
  const gone = new Set(support.targets(before).filter((id) => !left.has(id)));
  if (gone.size === 0) return after;
  const kept = all.flatMap((annotation): Annotation[] => {
    if (annotation.type === 'note') {
      if (annotation.to === undefined || !gone.has(annotation.to)) return [annotation];
      const { to: _, ...free } = annotation;
      return support.linkedNotesOnly ? [] : [free];
    }
    const around = annotation.around.filter((id) => !gone.has(id));
    if (around.length === annotation.around.length) return [annotation];
    return around.length > 0 ? [{ ...annotation, around }] : [];
  });
  const changed = kept.length < all.length || kept.some((annotation, i) => annotation !== all[i]);
  return changed ? support.replace(after, kept) : after;
}

function added<T>(
  support: AnnotationSupport<T>,
  model: T,
  annotation: Annotation,
): AnnotationAdded<T> {
  return { model: support.replace(model, [...support.list(model), annotation]), id: annotation.id };
}

/** An id that no element, note or frame has, and none of the notes and frames names. */
function newId<T>(support: AnnotationSupport<T>, model: T, prefix: string): string {
  const taken = new Set([
    ...support.targets(model),
    ...annotationIds({ annotations: support.list(model) }),
  ]);
  let n = 1;
  while (taken.has(`${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
}
