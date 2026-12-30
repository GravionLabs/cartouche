// The notes and frames of a diagram in words, for the text formats that show them only as comments.

import type { Annotation } from '@gravionlabs/cartouche-format';

/** What a note or frame calls the element with this id. */
export type NameOf = (id: string) => string;

/**
 * The names of the elements that notes and frames may name. An element without a name is called by
 * its id; one of the `lines`, which have none, by its ends; an unknown id says that it is one.
 */
export function namesOf(
  elements: Iterable<{ readonly id: string; readonly name?: string }>,
  lines: Iterable<{ readonly id: string; readonly from: string; readonly to: string }> = [],
): NameOf {
  const names = new Map<string, string>();
  for (const { id, name } of elements) names.set(id, name?.trim() ? name : id);
  const ends = new Map([...lines].map((line) => [line.id, line]));
  const end = (id: string) => names.get(id) ?? `${id} (unknown)`;
  return (id) => {
    const line = ends.get(id);
    return line ? `line from ${end(line.from)} to ${end(line.to)}` : end(id);
  };
}

/** `note on A: text` or `frame name around A, B`; `write` escapes what comes from the diagram. */
export function annotationRemark(
  annotation: Annotation,
  nameOf: NameOf,
  write: (value: string) => string,
): string {
  const named = (id: string) => write(nameOf(id));
  if (annotation.type === 'note') {
    const { to, text } = annotation;
    return `note${to === undefined ? '' : ` on ${named(to)}`}: ${write(text)}`;
  }
  const { name, around } = annotation;
  return `frame${name ? ` ${write(name)}` : ''} around ${around.map(named).join(', ')}`;
}
