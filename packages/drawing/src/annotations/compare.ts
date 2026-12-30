// What differs between the notes and frames of two states of a diagram, and both as one list, for
// every kind. They are matched by their id; their order is not part of the diagram, nor is the order
// of what a frame is around.

import type {
  Annotation,
  AnnotationLayout,
  DiagramDiff,
  DiffOptions,
  ElementChange,
  NoteAnnotation,
  Rect,
} from '@gravionlabs/cartouche-format';
import type { Mark } from '../comparison';
import { changed, fieldChanges, type Fields, merge, pair } from '../diff';
import { overlaps } from '../route/rect-index';
import { cut } from '../svg/frame';

/** The width of the start of its text that names a note in the changes, about 35 characters. */
const NAME_WIDTH = 280;

/** A note that became a frame, or the reverse, is another one: they share no more than the id. */
const matched = (from: readonly Annotation[], to: readonly Annotation[]) =>
  pair(from, to, ({ type, id }) => `${type} ${id}`);

const nameOf = (annotation: Annotation): string =>
  (annotation.type === 'note' ? cut(annotation.text.trim(), NAME_WIDTH) : annotation.name) ||
  annotation.id;

/** Without the position. */
const fieldsOf = (annotation: Annotation): Fields =>
  annotation.type === 'note'
    ? { text: annotation.text, to: annotation.to, color: annotation.color }
    : {
        name: annotation.name,
        color: annotation.color,
        around: [...new Set(annotation.around)].sort(),
      };

const positionOf = (annotation: Annotation): Fields => ({
  position: annotation.type === 'note' ? annotation.position : undefined,
});

/** The changes of the notes and frames: what was removed, added and changed, in this order. */
export function diffAnnotations(
  from: readonly Annotation[],
  to: readonly Annotation[],
  { positions = false }: DiffOptions = {},
): DiagramDiff {
  const { removed, added, kept } = matched(from, to);
  const entry =
    (change: 'removed' | 'added') =>
    (annotation: Annotation): ElementChange => ({
      change,
      element: annotation.type,
      name: nameOf(annotation),
      id: annotation.id,
    });
  let positionsChanged = 0;
  const changes = kept.flatMap(([old, now]) => {
    const moved = fieldChanges(positionOf(old), positionOf(now));
    positionsChanged += moved.length;
    const fields = fieldChanges(fieldsOf(old), fieldsOf(now));
    return changed(now.type, nameOf(now), now.id, positions ? [...fields, ...moved] : fields);
  });
  return {
    changes: [...removed.map(entry('removed')), ...added.map(entry('added')), ...changes],
    positionsChanged,
  };
}

/** What a removed note or frame is called in the diagram that holds both states. */
export interface PutBack {
  /** An id for it that nothing else has; asked once for each. */
  readonly idOf: (id: string) => string;
  /** The id there of an element of the old diagram; `undefined` when that diagram has none. */
  readonly targetOf: (id: string) => string | undefined;
}

/**
 * The new notes and frames with the removed ones, and the mark of each. What was removed leads to
 * what it led to; a removed frame around nothing that the old diagram had was not drawn, and is not
 * now.
 */
export function mergeAnnotations(
  from: readonly Annotation[],
  to: readonly Annotation[],
  { idOf, targetOf }: PutBack,
): { annotations: readonly Annotation[]; marks: ReadonlyMap<Annotation, Mark> } {
  const { removed, added, kept } = matched(from, to);
  const marks = new Map<Annotation, Mark>();
  for (const annotation of added) marks.set(annotation, 'added');
  for (const [old, now] of kept) {
    if (fieldChanges(fieldsOf(old), fieldsOf(now)).length > 0) marks.set(now, 'changed');
  }
  const back = (annotation: Annotation): Annotation | undefined => {
    if (annotation.type === 'note') {
      const { to: target, ...note } = annotation;
      const leads = target === undefined ? undefined : targetOf(target);
      return { ...note, id: idOf(note.id), ...(leads !== undefined && { to: leads }) };
    }
    const around = annotation.around.flatMap((id) => targetOf(id) ?? []);
    return around.length > 0 ? { ...annotation, id: idOf(annotation.id), around } : undefined;
  };
  const now = new Map(kept);
  const gone = new Set(removed);
  const annotations = merge<Annotation>(
    to,
    from,
    (old) => now.get(old),
    (old) => {
      const ghost = gone.has(old) ? back(old) : undefined;
      if (ghost) marks.set(ghost, 'removed');
      return ghost;
    },
  );
  return { annotations, marks };
}

/** What of one state a removed note must not cover. */
export interface Coverable {
  /** What an element covers: its card, or the heading of one with others in it. */
  readonly cards: ReadonlyMap<string, Rect>;
  /** The places of the notes and frames. */
  readonly places: AnnotationLayout | undefined;
}

/**
 * The notes and frames of a diagram with both states, with the `marks` of {@link mergeAnnotations}.
 * As a removed element, a removed note gives up its position when it would cover something of the new
 * diagram there that it did not cover before. `before` is the old state; `now` is both together, with
 * the cards of the elements that stay only. They are asked only when a removed note has a position.
 */
export function withoutCovering(
  annotations: readonly Annotation[],
  marks: Map<object, Mark>,
  before: () => Coverable,
  now: () => Coverable,
): readonly Annotation[] {
  const placed = (annotation: Annotation): annotation is NoteAnnotation =>
    marks.get(annotation) === 'removed' &&
    annotation.type === 'note' &&
    annotation.position !== undefined;
  if (!annotations.some(placed)) return annotations;

  const solid = ({ cards, places }: Coverable): ReadonlyMap<string, Rect> =>
    new Map([
      ...cards,
      ...(places?.notes ?? []),
      ...[...(places?.frames ?? [])].flatMap(([id, { name }]) =>
        name ? [[id, name] as const] : [],
      ),
    ]);
  const [old, both] = [before(), now()];
  const [was, is] = [solid(old), solid(both)];
  const removed = new Set(annotations.filter((a) => marks.get(a) === 'removed').map((a) => a.id));
  const stay = [...is].filter(([id]) => !removed.has(id));
  return annotations.map((annotation) => {
    if (!placed(annotation)) return annotation;
    // With its position it stands exactly where it stood in the old diagram.
    const rect = is.get(annotation.id)!;
    const covers = stay.some(([id, other]) => {
      const earlier = was.get(id);
      return overlaps(rect, other) && !(earlier && overlaps(rect, earlier));
    });
    if (!covers) return annotation;
    const { position: _, ...free } = annotation;
    marks.set(free, 'removed');
    return free;
  });
}
