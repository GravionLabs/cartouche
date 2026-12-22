// The escaping of names and texts in Mermaid, for every kind of diagram.

/** A name or text in quotes, after `as` or after a colon. */
export function text(value: string): string {
  return escape(value, /[#&<>"'`\\~*_$%{}()[\];:|]/g);
}

/**
 * Mermaid's entity codes, `#60;` for `<`, on one line. Mermaid takes a whole line with `direction LR`
 * (or `TB`, `BT`, `RL`), even within quotes, as a direction statement, so that space is a code too.
 */
export function escape(value: string, special: RegExp): string {
  return value
    .replace(/\s+/g, ' ')
    .replace(special, (c) => `#${c.charCodeAt(0)};`)
    .replace(/direction (?=TB|BT|LR|RL)/g, 'direction#32;');
}
