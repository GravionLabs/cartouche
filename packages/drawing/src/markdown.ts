// The parts of a documentation page that every kind of diagram shares.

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
