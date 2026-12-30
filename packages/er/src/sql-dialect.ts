// Which dialect a text of SQL has. It is asked once, before the text is cut into words, because the
// rules for strings and comments differ: what is a comment in one dialect is code in another. It
// walks through the text forward, at most twice.

import { closingQuote } from './sql-source';

export type SqlDialect = 'mysql' | 'other';

/**
 * Where something starts that the walk has to know: a string or name, a comment, the rows of
 * `COPY`, or a sign of MySQL: `ENGINE=`, `AUTO_INCREMENT` or a `KEY` line. That line has its name or
 * its first column in backticks, or no name (`key varchar(10)` is a column).
 */
const TOKEN =
  /['"`#]|--|\/\*|\bFROM\s+STDIN\b|\bENGINE\s*=|\bAUTO_INCREMENT\b|[,(]\s*(?:(?:UNIQUE|FULLTEXT|SPATIAL)\s+)?KEY\s*(?:`[^`\r\n]*`\s*\(|\(|[\p{L}\p{N}_$]+\s*\((?=\s*`))/giu;
const LINE_END = /[\r\n]/g;

/**
 * Whether `text` has a name in backticks and a sign of MySQL, both outside of strings and comments;
 * `undefined` when a string or a name is not closed by these rules.
 *
 * @param mysql whether `\` escapes in a string and `#` starts a comment
 */
function signsOfMysql(text: string, mysql: boolean): boolean | undefined {
  let backticks = false;
  let sign = false;
  TOKEN.lastIndex = 0;
  for (let found = TOKEN.exec(text); found; found = TOKEN.exec(text)) {
    const token = found[0];
    const after = TOKEN.lastIndex;
    if (token === "'" || token === '"' || token === '`') {
      const end = closingQuote(text, token, after, mysql && token !== '`');
      if (end === undefined) return undefined;
      backticks ||= token === '`';
      TOKEN.lastIndex = end;
    } else if (token === '--' || (token === '#' && mysql)) {
      LINE_END.lastIndex = after;
      TOKEN.lastIndex = LINE_END.exec(text) ? LINE_END.lastIndex : text.length;
    } else if (token === '/*') {
      // Such as `/*!40101 … */`, which only MySQL and MariaDB write. They read what it holds, so a
      // `*/` in a string does not end it.
      if (text[after] === '!') {
        sign = true;
        if (mysql) continue;
      }
      const end = text.indexOf('*/', after);
      TOKEN.lastIndex = end < 0 ? text.length : end + 2;
    } else if (/^FROM/i.test(token)) {
      // Rows of `COPY` follow, which only PostgreSQL has: what they hold says nothing.
      break;
    } else if (token !== '#') {
      sign = true;
      // A `KEY` line may hold its name in backticks.
      backticks ||= token.includes('`');
    }
  }
  return backticks && sign;
}

/**
 * `mysql` for a schema of MySQL or MariaDB, told by a name in backticks together with `ENGINE=`,
 * `AUTO_INCREMENT`, a `KEY` line or a `/*!` comment. Backticks alone are no sign, since SQLite takes
 * them.
 */
export function sqlDialect(text: string): SqlDialect {
  if (!text.includes('`')) return 'other';
  // A string that ends in a backslash, as SQLite has it, is not closed by the rules of MySQL.
  return (signsOfMysql(text, true) ?? signsOfMysql(text, false)) ? 'mysql' : 'other';
}
