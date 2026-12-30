// PlantUML has no word that names the kind of a diagram: it is told by the statements. Only the first
// word of each statement outside of class bodies, notes, styles and comments is looked at.

import { DiagramFormatError } from '@gravionlabs/cartouche-format';
import {
  type PlantUmlDiagram,
  plantUmlDiagram,
} from '@gravionlabs/cartouche-drawing/plantuml-source';

export interface PlantUmlKind {
  /**
   * `other` is a kind that is not read. `unknown` is a text in which nothing tells the kind, such as
   * an empty diagram, or one that has no frame.
   */
  readonly kind: 'class' | 'sequence' | 'other' | 'unknown';
  /** The first line that tells the kind: its number and its text. */
  readonly line?: { readonly number: number; readonly text: string };
}

/**
 * After `title`, what makes it the name of a class and not the start of a title: a writer of PlantUML
 * escapes each of these at the start of a title.
 */
export const TITLE_ARROW =
  /[ \t]*(?:"[^"]*"[ \t]*)?(?:<\||<|o(?=--|\.\.)|\*)?(?:--|\.\.|[-.]\|?>|<(?!U\+))/y;

const SEQUENCE_ONLY = /^(?:autonumber(?![^ \t])|(?:note|ref)[ \t]+over[ \t])/;
/** The start of a block of a sequence diagram with its label, and the line that ends one. */
const BLOCK = /^(?:alt|opt|loop|par|break|critical|else|box)[ \t]/;
const BLOCK_END = /^end(?:[ \t]+box)?$/;

/** What a line of a `skinparam` statement adds to the depth of the braces of its block. */
export function skinparamDepth(line: string): number {
  if (line.endsWith('{')) return 1;
  return line === '}' ? -1 : 0;
}

/** Words of kinds that are not read. */
const OTHER = new Set([
  'agent',
  'artifact',
  'card',
  'circle',
  'cloud',
  'component',
  'file',
  'folder',
  'frame',
  'hexagon',
  'if',
  'map',
  'node',
  'object',
  'partition',
  'rectangle',
  'stack',
  'start',
  'state',
  'stop',
  'storage',
  'usecase',
]);
/** Words of a participant of a sequence diagram, which other diagrams have too. */
const SEQUENCE = new Set([
  'activate',
  'actor',
  'boundary',
  'collections',
  'control',
  'database',
  'entity',
  'participant',
  'queue',
]);
const CLASS = new Set(['abstract', 'annotation', 'class', 'enum', 'interface']);

// All patterns are sticky and cannot backtrack.
const WORD = /[a-z]+(?![\p{L}\p{N}_])/uy;
const ARROW_AHEAD = /[ \t]*(?:"[^"]*"[ \t]*)?(?:<\||<|o(?=[-.])|\*)?[-.]/y;
/** A line of dashes or dots with its two ends, quoted texts taken out. */
const ARROWS =
  /(<\||<<|<|(?<![\p{L}\p{N}_])o|\*)?(-+|\.+)(\[[^\]]*\]-*)?(\|>|>>|>|o(?![\p{L}\p{N}_])|\*)?/gu;

export function plantUmlKind(text: string): PlantUmlKind {
  let diagram: PlantUmlDiagram;
  try {
    diagram = plantUmlDiagram(text);
  } catch (error) {
    if (error instanceof DiagramFormatError) return { kind: 'unknown' };
    throw error;
  }
  return plantUmlKindOf(diagram);
}

export function plantUmlKindOf({ type, start, body }: PlantUmlDiagram): PlantUmlKind {
  const at = (cursor: { line: number; text: string }) => ({
    number: cursor.line,
    text: cursor.text.trim(),
  });
  if (type !== 'uml') return { kind: 'other', line: at(start) };
  let isClass: PlantUmlKind | undefined;
  let isSequence: PlantUmlKind | undefined;
  /** The line that ends what is skipped. */
  let until: RegExp | undefined;
  /** The open braces of a `skinparam` block, which holds further blocks. */
  let depth = 0;
  const hasBlocks = body.some((cursor) => BLOCK_END.test(cursor.text.trim()));
  for (const cursor of body) {
    const line = cursor.text.trim();
    if (depth > 0) {
      depth += skinparamDepth(line);
      continue;
    }
    if (until) {
      if (until.test(line)) until = undefined;
      continue;
    }
    if (!line || line.startsWith('!')) continue;
    if (line.startsWith('<style>')) {
      if (!line.includes('</style>')) until = /<\/style>$/;
      continue;
    }
    // In a text with blocks, what follows the word of one is its label, whatever it looks like.
    if (hasBlocks && BLOCK.test(line)) continue;
    TITLE_ARROW.lastIndex = 'title'.length;
    if (/^title[ \t]/.test(line) && !TITLE_ARROW.test(line)) continue;
    WORD.lastIndex = 0;
    let word = WORD.exec(line)?.[0] ?? '';
    ARROW_AHEAD.lastIndex = word.length;
    if (word && ARROW_AHEAD.test(line)) word = '';
    // Only a sequence diagram has these, also one without a message.
    if (SEQUENCE_ONLY.test(line)) isSequence ??= { kind: 'sequence', line: at(cursor) };
    if (word === 'note') {
      if (!line.includes(':') && !line.includes('"')) until = /^end ?note$/;
      continue;
    }
    if (word === 'skinparam') {
      depth = skinparamDepth(line);
      continue;
    }
    const other =
      OTHER.has(word) || (word === 'entity' && line.endsWith('{')) || /^(?:\[|\(|:|===)/.test(line);
    if (other) return { kind: 'other', line: at(cursor) };
    if (CLASS.has(word)) {
      isClass ??= { kind: 'class', line: at(cursor) };
      if (line.endsWith('{')) until = /^\}$/;
      continue;
    }
    if (word === 'package' || word === 'namespace') continue;
    // What follows a colon is a text.
    const [statement = ''] = line.replace(/"[^"]*"/g, '""').split(':', 1);
    let message = SEQUENCE.has(word);
    for (const [, head = '', body = '', , tail = ''] of statement.matchAll(ARROWS)) {
      const pointed = /[<>]/.test(head + tail);
      if (head.includes('|') || tail.includes('|') || (!pointed && (head || tail))) {
        isClass ??= { kind: 'class', line: at(cursor) };
      }
      // A message is a line of dashes; one of dots with a head is a dependency.
      else if (pointed && body.startsWith('-')) message = true;
    }
    if (message) isSequence ??= { kind: 'sequence', line: at(cursor) };
  }
  return isClass ?? isSequence ?? { kind: 'unknown' };
}
