// Notes and frames, the list `annotations` that is the same in every kind of diagram (ADR 0975). A
// kind calls these functions in its reader, writer and checks.

import {
  color,
  compact,
  element,
  fail,
  list,
  mapping,
  member,
  optional,
  point,
  required,
} from './checks';
import type { NodeColor } from './color';
import type { DocumentPath } from './errors';
import type { Finding, Severity } from './finding';
import { type Point, type Rect, roundPoint } from './point';
import { omitUnset } from './write';

export interface NoteAnnotation {
  readonly id: string;
  readonly type: 'note';
  readonly text: string;
  /** The id of the element its line leads to. */
  readonly to?: string;
  readonly color?: NodeColor;
  readonly position?: Point;
}

export interface FrameAnnotation {
  readonly id: string;
  readonly type: 'frame';
  readonly name?: string;
  readonly color?: NodeColor;
  /** The ids of its elements, at least one. */
  readonly around: readonly string[];
}

export type Annotation = NoteAnnotation | FrameAnnotation;

/** A model with notes and frames. */
export interface Annotated {
  /** Absent rather than empty. */
  readonly annotations?: readonly Annotation[];
}

/** How a program without knowledge of a kind reaches the notes and frames of its model `T`. */
export interface AnnotationSupport<T> {
  /** The notes and frames in the order of the file; empty when there are none. */
  list(model: T): readonly Annotation[];
  /** The model with this list instead of its own; the given one is not changed. */
  replace(model: T, annotations: readonly Annotation[]): T;
  /** The ids that `to` and `around` may name, those of the elements and not of annotations. */
  targets(model: T): readonly string[];
  /** The rule {@link AnnotationRule.linkedNotesOnly} of the kind; absent where a note may stand alone. */
  readonly linkedNotesOnly?: boolean;
}

/** What a kind allows of notes and frames beyond what all kinds share. */
export interface AnnotationRule {
  /**
   * Every note leads to an element and is placed automatically: it has `to` and no `position`. For a
   * kind whose elements have no positions either.
   */
  readonly linkedNotesOnly?: boolean;
}

/**
 * The fields of each type, in the order they are written. The reader refuses any other, and a test of
 * each kind keeps its JSON Schema in step with these lists.
 */
export const ANNOTATION_FIELDS = {
  note: ['id', 'type', 'text', 'to', 'color', 'position'],
  frame: ['id', 'type', 'name', 'color', 'around'],
} as const satisfies Record<Annotation['type'], readonly string[]>;

const TYPES = ['note', 'frame'] as const satisfies readonly Annotation['type'][];

/** The severity of each code; docs/guide/lint-rules.md lists them. */
export const ANNOTATION_FINDING_SEVERITY = {
  'unknown-note-target': 'error',
  'unknown-frame-element': 'error',
  'repeated-frame-element': 'warning',
} as const satisfies Record<string, Severity>;

export type AnnotationFindingCode = keyof typeof ANNOTATION_FINDING_SEVERITY;

export interface AnnotationFinding extends Finding<AnnotationFindingCode> {
  /** The id of the note or frame. */
  readonly elementId: string;
  /** The value in the document the finding is about. */
  readonly path: DocumentPath;
}

/**
 * The value of the field `annotations`, or `undefined` for none. `id` is the reader of ids of the
 * whole document, `rule` what the kind allows. Whether `to` and `around` name an element is not
 * checked here.
 *
 * @throws DiagramFormatError with the path of the value in the document
 */
export function readAnnotations(
  value: unknown,
  id: (record: Record<string, unknown>, at: DocumentPath) => string,
  { linkedNotesOnly = false }: AnnotationRule = {},
): readonly Annotation[] | undefined {
  const annotations = list(value, ['annotations'], (item, at): Annotation => {
    // The type first, as it says which fields are known.
    const type = member(mapping(item, at)['type'], TYPES, [...at, 'type']);
    const record = element(item, ANNOTATION_FIELDS[type], at);
    if (type === 'note') {
      const own = id(record, at);
      const text = required(record['text'], [...at, 'text']);
      const to = optional(record['to'], [...at, 'to']);
      if (linkedNotesOnly && to === undefined) {
        fail(
          [...at, 'to'],
          'must be the id of an element: every note of this diagram leads to one',
        );
      }
      if (linkedNotesOnly && record['position'] !== undefined) {
        fail(
          [...at, 'position'],
          'must be left out: a note of this diagram is placed automatically beside the element in "to"',
        );
      }
      return compact<NoteAnnotation>({
        id: own,
        type,
        text,
        to,
        color: color(record['color'], [...at, 'color']),
        position: point(record['position'], [...at, 'position']),
      });
    }
    const around = list(record['around'], [...at, 'around'], required);
    if (around.length === 0) fail([...at, 'around'], 'must name at least one element');
    return compact<FrameAnnotation>({
      id: id(record, at),
      type,
      name: optional(record['name'], [...at, 'name']),
      color: color(record['color'], [...at, 'color']),
      around,
    });
  });
  return annotations.length > 0 ? annotations : undefined;
}

/** The value of the field `annotations` for a writer, its keys in the order of the file. */
export function annotationEntries({ annotations }: Annotated): readonly object[] | undefined {
  return annotations?.map((annotation) => {
    if (annotation.type === 'note') {
      const { id, type, text, to, color: own, position } = annotation;
      return omitUnset({
        id,
        type,
        text,
        to,
        color: own,
        position: position && pointEntry(position),
      });
    }
    const { id, type, name, color: own, around } = annotation;
    return omitUnset({ id, type, name, color: own, around });
  });
}

function pointEntry(position: Point): Point {
  const { x, y } = roundPoint(position);
  return { x, y };
}

/** The mistakes of the notes and frames of a model whose elements have the ids `targets`. */
export function annotationFindings(
  { annotations = [] }: Annotated,
  targets: readonly string[],
): readonly AnnotationFinding[] {
  const known = new Set(targets);
  const findings: AnnotationFinding[] = [];
  const report = (
    code: AnnotationFindingCode,
    elementId: string,
    message: string,
    path: DocumentPath,
  ) =>
    findings.push({
      severity: ANNOTATION_FINDING_SEVERITY[code],
      code,
      message,
      elementId,
      path: ['annotations', ...path],
    });

  annotations.forEach((annotation, i) => {
    const { id } = annotation;
    if (annotation.type === 'note') {
      const { to } = annotation;
      if (to === undefined || known.has(to)) return;
      report('unknown-note-target', id, `The note "${id}" leads to the unknown element "${to}"`, [
        i,
        'to',
      ]);
      return;
    }
    const seen = new Set<string>();
    annotation.around.forEach((name, j) => {
      const path = [i, 'around', j];
      if (seen.has(name)) {
        const message = `The frame "${id}" names the element "${name}" more than once`;
        report('repeated-frame-element', id, message, path);
      } else if (!known.has(name)) {
        const message = `The frame "${id}" is around the unknown element "${name}"`;
        report('unknown-frame-element', id, message, path);
      }
      seen.add(name);
    });
  });
  return findings;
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
 * The support of a kind whose model keeps its notes and frames in `annotations`; `targets` gives the
 * ids of its elements.
 */
export function annotationSupport<T extends Annotated>(
  targets: (model: T) => readonly string[],
): AnnotationSupport<T> {
  return {
    list: ({ annotations = [] }) => annotations,
    replace(model, annotations) {
      if (annotations.length > 0) return { ...model, annotations };
      const { annotations: _, ...rest } = model;
      return rest as T;
    },
    targets,
  };
}

/**
 * The notes and frames of a part of a diagram with the elements `ids`: the notes that lead to one of
 * them, where `places` draws them, and each frame around those of its elements that are in the part.
 * `undefined` for none.
 */
export function partAnnotations(
  { annotations = [] }: Annotated,
  ids: ReadonlySet<string>,
  places: ReadonlyMap<string, Rect>,
): readonly Annotation[] | undefined {
  const part = annotations.flatMap((annotation): Annotation[] => {
    if (annotation.type === 'note') {
      if (annotation.to === undefined || !ids.has(annotation.to)) return [];
      const { x, y } = places.get(annotation.id)!;
      return [{ ...annotation, position: { x, y } }];
    }
    const around = annotation.around.filter((id) => ids.has(id));
    return around.length > 0 ? [{ ...annotation, around }] : [];
  });
  return part.length > 0 ? part : undefined;
}
