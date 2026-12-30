// What Mermaid text of every kind of diagram shares: the escaping of names and texts, and the lines
// for those who cannot see the picture and the comments on notes and frames.

import type { Annotation } from '@gravionlabs/cartouche-format';
import { annotationRemark, type NameOf } from './annotations/remark';

/** The notes and frames as comment lines, which Mermaid does not show. */
export function mermaidAnnotations(
  annotations: readonly Annotation[] = [],
  nameOf: NameOf,
): string[] {
  return annotations.map((annotation) => `  %% ${annotationRemark(annotation, nameOf, text)}`);
}

/** `accTitle` and `accDescr`. Mermaid takes no empty title, so a name of only spaces has none. */
export function accessibility(name: string, alternative: string): string[] {
  const title = name.trim();
  return [...(title ? [`  accTitle: ${text(title)}`] : []), `  accDescr: ${text(alternative)}`];
}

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
