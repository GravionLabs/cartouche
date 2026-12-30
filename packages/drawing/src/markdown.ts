// The parts of a documentation page that every kind of diagram shares.

import type { Annotation, FrameAnnotation, NoteAnnotation } from '@gravionlabs/cartouche-format';

/**
 * The first blocks of a page: the name, the description and the picture, which is referred to as
 * `<baseName>.svg`, next to the page. Its alternative text is the name and `summary`, the sentence on
 * what is drawn; the description is a paragraph already.
 */
export function heading(
  { name, description }: { readonly name: string; readonly description?: string },
  baseName: string,
  summary: string,
): string[] {
  const blocks = [`# ${escape(name)}`];
  if (description) blocks.push(paragraph(description));
  blocks.push(`![${escape(`${name}: ${summary}`)}](${destination(`${baseName}.svg`)})`);
  return blocks;
}

/** A table of cells that are escaped already, or a sentence when there is no row. */
export function table(head: readonly string[], rows: readonly (readonly string[])[]): string {
  if (rows.length === 0) return 'None.';
  const line = (cells: readonly string[]) => `| ${cells.join(' | ')} |`;
  return [line(head), line(head.map(() => ':--')), ...rows.map(line)].join('\n');
}

/**
 * The section "Notes and frames": a table of the notes with the element each leads to and one of the
 * frames with their elements, only those that have a row. No block for a diagram without any, so that
 * its page stays as it was. `names` has the name of each element, not escaped; an id that is not in it
 * shows marked as unknown.
 */
export function annotationSection(
  annotations: readonly Annotation[] | undefined,
  names: ReadonlyMap<string, string>,
): string[] {
  if (!annotations?.length) return [];
  const named = (id: string) => escape(names.get(id) ?? `${id} (unknown)`);
  const notes = annotations.filter((a): a is NoteAnnotation => a.type === 'note');
  const frames = annotations.filter((a): a is FrameAnnotation => a.type === 'frame');
  const blocks = ['## Notes and frames'];
  if (notes.length > 0) {
    const rows = notes.map(({ text, to }) => [escape(text), to === undefined ? '' : named(to)]);
    blocks.push(table(['Note', 'Leads to'], rows));
  }
  if (frames.length > 0) {
    const rows = frames.map(({ name, around }) => [
      escape(name ?? ''),
      around.map(named).join(', '),
    ]);
    blocks.push(table(['Frame', 'Elements'], rows));
  }
  return blocks;
}

/**
 * `names`, the names of the elements of a diagram, with those of its lines: the own text of a line,
 * or else what it connects, as `A → B`. For {@link annotationSection}.
 */
export function withLineNames<L extends { readonly id: string; from: string; to: string }>(
  names: Iterable<readonly [string, string]>,
  lines: readonly L[],
  textOf: (line: L) => string | undefined = () => undefined,
): Map<string, string> {
  const all = new Map(names);
  const end = (id: string) => all.get(id) ?? `${id} (unknown)`;
  // Named before any line is added: a line connects elements, not lines.
  const named = lines.map(
    (line) => [line.id, textOf(line)?.trim() || `${end(line.from)} → ${end(line.to)}`] as const,
  );
  for (const [id, name] of named) all.set(id, name);
  return all;
}

/** Text on one line that Markdown shows as it is. */
export function escape(value: string): string {
  return value.replace(/\s+/g, ' ').replace(/[\\`*_[\]<>&#|~$]/g, '\\$&');
}

/** Text of several lines, none of which starts a list, a rule or a heading. */
export function paragraph(value: string): string {
  return value
    .split(/\r?\n/)
    .map((line) =>
      escape(line.trim())
        .replace(/^([-+=])/, '\\$1')
        .replace(/^(\d+)([.)])/, '$1\\$2'),
    )
    .join('\n');
}

/** A relative link: spaces, parentheses and the like would end or break it. */
function destination(file: string): string {
  return encodeURIComponent(file).replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29'));
}
