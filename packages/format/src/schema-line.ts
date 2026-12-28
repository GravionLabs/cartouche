// The one comment that is kept: the line that binds a file to its JSON Schema (ADR 0569). It needs
// no YAML parser, so it can lie in the first bundle of the editor.

/** The modeline of the YAML language server that names a schema. */
const SCHEMA_LINE = /^#[ \t]*yaml-language-server[ \t]*:[ \t]*\$schema=\S/;

/**
 * The schema line of a text as it was written, without its line break and a byte order mark; `null`
 * when the first line of the text is none.
 */
export function schemaLineOf(text: string): string | null {
  const start = text.startsWith('\uFEFF') ? 1 : 0;
  if (text[start] !== '#') return null;
  const end = text.slice(start).search(/[\r\n]/);
  const line = text.slice(start, end < 0 ? undefined : start + end);
  return SCHEMA_LINE.test(line) ? line : null;
}

/** The text without its schema line and the line break after it; unchanged when it has none. */
export function withoutSchemaLine(text: string): string {
  const line = schemaLineOf(text);
  if (line === null) return text;
  return text.slice(text.indexOf(line) + line.length).replace(/^(\r\n|\r|\n)/, '');
}

/** The text of a file: the schema line, if there is one, before the text written for the model. */
export function withSchemaLine(line: string | null, text: string): string {
  return line === null ? text : `${line}\n${text}`;
}
