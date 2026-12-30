// Edits of notes and frames (ADR 0975) for a program that knows no kind: a model in, a model out.
// Of the other files only types and `point`: the editor has this in its first bundle, without YAML and
// the layout.

import type { Annotated, Annotation, AnnotationSupport, NoteAnnotation } from './annotations';
import type { NodeColor } from './color';
import type { DiagramKind } from './kind';
import { type Point, roundPoint } from './point';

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

/** Where a note goes. */
export interface NoteMove {
  readonly id: string;
  readonly position: Point;
}

/**
 * Moves notes to places, in whole pixels. Moves of anything else are ignored; the same model when no
 * note gets another position, or where notes have no place.
 */
export function moveNotes<T>(
  support: AnnotationSupport<T>,
  model: T,
  moves: readonly NoteMove[],
): T {
  if (support.linkedNotesOnly) return model;
  const places = new Map(moves.map(({ id, position }) => [id, roundPoint(position)]));
  return withNotes(support, model, (note) => {
    const to = places.get(note.id);
    if (!to || (to.x === note.position?.x && to.y === note.position.y)) return note;
    return { ...note, position: to };
  });
}

/** Whether a note has a position. */
export function hasPlacedNotes<T>(support: AnnotationSupport<T>, model: T): boolean {
  return support
    .list(model)
    .some((annotation) => annotation.type === 'note' && annotation.position);
}

/** Removes the positions of all notes, so that the layout places them; the same model without any. */
export function clearNotePositions<T>(support: AnnotationSupport<T>, model: T): T {
  return withNotes(support, model, (note) => {
    if (!note.position) return note;
    const { position: _, ...rest } = note;
    return rest;
  });
}

/** The same model when `change` returns every note as it was. */
function withNotes<T>(
  support: AnnotationSupport<T>,
  model: T,
  change: (note: NoteAnnotation) => NoteAnnotation,
): T {
  const all = support.list(model);
  const next = all.map((annotation) =>
    annotation.type === 'note' ? change(annotation) : annotation,
  );
  return next.some((annotation, i) => annotation !== all[i]) ? support.replace(model, next) : model;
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
 * Fields of a note or frame to set; `to`, `name` and `color` set to `undefined` are removed. Those the
 * type of the annotation does not have are ignored.
 */
export interface AnnotationChanges {
  readonly color?: NodeColor | undefined;
  /** Of a note. */
  readonly text?: string;
  /** Of a note. */
  readonly to?: string | undefined;
  /** Of a frame. */
  readonly name?: string | undefined;
  /** Of a frame. */
  readonly around?: readonly string[];
}

/**
 * Changes a note or frame. The same model when nothing changes, for an id that is neither, and where a
 * part of the change is refused: a text without content, a `to` that is no element, none for a kind
 * with linked notes only, a frame without elements, or a new element of a frame that the model does
 * not have.
 */
export function changeAnnotation<T>(
  support: AnnotationSupport<T>,
  model: T,
  id: string,
  changes: AnnotationChanges,
): T {
  const all = support.list(model);
  const before = all.find((annotation) => annotation.id === id);
  if (!before) return model;
  const after = changed(support, model, before, changes);
  return after
    ? support.replace(
        model,
        all.map((annotation) => (annotation === before ? after : annotation)),
      )
    : model;
}

/** `undefined` when the change is refused or changes nothing. */
function changed<T>(
  support: AnnotationSupport<T>,
  model: T,
  before: Annotation,
  changes: AnnotationChanges,
): Annotation | undefined {
  const fields: readonly (keyof AnnotationChanges)[] =
    before.type === 'note' ? ['color', 'text', 'to'] : ['color', 'name', 'around'];
  const next: Record<string, unknown> = { ...before };
  let differs = false;
  for (const field of fields) {
    if (!(field in changes)) continue;
    const value = changes[field];
    const old = next[field];
    if (field === 'text' && !changes.text?.trim()) return undefined;
    if (field === 'to') {
      const known = changes.to === undefined ? !support.linkedNotesOnly : isTarget(changes.to);
      if (changes.to !== old && !known) return undefined;
    }
    if (field === 'around') {
      const around = changes.around ?? [];
      const held = before.type === 'frame' ? before.around : [];
      if (around.length === 0) return undefined;
      if (around.some((name) => !held.includes(name) && !isTarget(name))) return undefined;
      if (around.length === held.length && around.every((name, i) => name === held[i])) continue;
    } else if (value === old) continue;
    differs = true;
    if (value === undefined) delete next[field];
    else next[field] = value;
  }
  return differs ? (next as unknown as Annotation) : undefined;

  function isTarget(name: string): boolean {
    return support.targets(model).includes(name);
  }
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
export function newId<T>(support: AnnotationSupport<T>, model: T, prefix: string): string {
  const taken = new Set([
    ...support.targets(model),
    ...annotationIds({ annotations: support.list(model) }),
  ]);
  let n = 1;
  while (taken.has(`${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
}
