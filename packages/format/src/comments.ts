import { Lexer } from 'yaml';
import { commentedAsRead, marksComment } from './read';

/** Whether a YAML text, valid or not, holds a comment; a `#` inside a value is none. */
export function hasYamlComments(text: string): boolean {
  // Most texts that are written from a diagram have no `#` at all.
  if (!text.includes('#')) return false;
  // The reader has looked already, unless the text was never read or was too large or too deep.
  const known = commentedAsRead(text);
  if (known !== undefined) return known;
  // The words are enough, without the parser: the text may be read for its positions next.
  let previous = '';
  for (const lexeme of new Lexer().lex(text)) {
    if (marksComment(previous, lexeme)) return true;
    previous = lexeme;
  }
  return false;
}
