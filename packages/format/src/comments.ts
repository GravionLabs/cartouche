import { Lexer } from 'yaml';
import { commentedAsRead, marksComment } from './read';
import { withoutSchemaLine } from './schema-line';

/**
 * Whether a YAML text, valid or not, holds a comment that is not kept: a `#` inside a value is none,
 * and the schema line at the top is kept (ADR 0569).
 */
export function hasYamlComments(text: string): boolean {
  // Most texts that are written from a diagram have no `#` at all.
  if (!text.includes('#')) return false;
  const rest = withoutSchemaLine(text);
  // The reader has looked already, unless the text was never read or was too large or too deep. Of a
  // text with a schema line it saw that comment too, so only a text without any is settled.
  const known = commentedAsRead(text);
  if (known !== undefined && (!known || rest === text)) return known;
  // The words are enough, without the parser: the text may be read for its positions next.
  let previous = '';
  for (const lexeme of new Lexer().lex(rest)) {
    if (marksComment(previous, lexeme)) return true;
    previous = lexeme;
  }
  return false;
}
