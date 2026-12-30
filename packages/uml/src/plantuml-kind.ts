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

const SEQUENCE_ONLY =
  /^(?:(?:autonumber|return)(?![^ \t])|autoactivate[ \t]+o(?:n|ff)$|(?:[hr]?note|ref)[ \t]+over[ \t])/;
/** A message from outside, or one with half an arrowhead. */
const SEQUENCE_ARROW =
  /^(?:[[?][ox]?[-<\\/]|(?:"[^"]*"|[\p{L}\p{N}_.]+)[ \t]*[ox]?(?:-+[\\/]{1,2}|[\\/]{1,2}-+)[ox]?[ \t])/u;
/** A divider or a delay, whose text may look like anything. */
const SEPARATOR = /^(?:==(?!=).*==|\.\.\..*)$/;
/** The start of a block of a sequence diagram with its label, and the line that ends one. */
const SEQUENCE_BLOCK = /^(?:alt|opt|loop|par|break|critical|group|else|box)[ \t]/;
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
const CLASS = new Set([
  'abstract',
  'annotation',
  'class',
  'dataclass',
  'enum',
  'exception',
  'interface',
  'metaclass',
  'protocol',
  'record',
  'stereotype',
  'struct',
]);

// All patterns are sticky and cannot backtrack.
const WORD = /[a-z]+(?![\p{L}\p{N}_])/uy;
const ARROW_AHEAD = /[ \t]*(?:"[^"]*"[ \t]*)?(?:<\||<|o(?=[-.])|\*|\+|\^)?[-.]/y;
/** A line of dashes or dots with its two ends, quoted texts taken out. */
const ARROWS =
  /(<\||<<|<|(?<![\p{L}\p{N}_])o|\*|\+|\^)?(-+|\.+)(\[[^\]]*\]-*)?(\|>|>>|>|o(?![\p{L}\p{N}_])|\*|\+|\^)?/gu;
/** A direction within an arrow, which a sequence diagram does not have. */
const DIRECTED =
  /[-.](?:\[[^[\]]*\])?(?:left|lef|le|l|right|righ|rig|ri|r|up|u|down|dow|do|d)(?:\[[^[\]]*\])?[-.]+(?![-.\p{L}\p{N}_])/u;
/** The member an arrow of a class diagram starts or ends at: `A::id`. */
const MEMBER = /(?<=[\p{L}\p{N}_"])::(?:"[^"]*"|[\p{L}\p{N}_]+)/gu;
/** The ends of an association class: `(A, B)`. */
const PAIR = /^\(\s*[\p{L}\p{N}_."]+\s*,\s*[\p{L}\p{N}_."]+\s*\)/u;
const CLASS_MARK = /^[-+#~](?=(?:abstract|annotation|class|enum|interface)(?![\p{L}\p{N}_]))/u;
/** A quoted text, in which nothing is a link, or a link. */
const QUOTED_OR_LINK = /"[^"]*"|\[\[[^[\]]*\]\]/g;
/** The color that may end a message. */
const COLOR = /#\w+$/y;

/** The first line of a legend, header, footer or caption of several lines. */
const BLOCK =
  /^(?:(?:left|right|center)[ \t]+)?(header|footer|caption)$|^(legend)(?:[ \t]+(?:top|bottom|left|right|center))*$/;

/**
 * A statement without what a message does to lifelines, after its arrow; `--++`, or the `--` of
 * `A->o--`, would look like a relation of classes. Only the end of the statement is looked at, so
 * that this takes linear time.
 */
function withoutLifelines(statement: string): string {
  let rest = statement.trimEnd();
  COLOR.lastIndex = rest.lastIndexOf('#');
  if (COLOR.lastIndex >= 0 && COLOR.test(rest)) {
    rest = rest.slice(0, rest.lastIndexOf('#')).trimEnd();
  }
  const mark = ['--++', '++--', '--'].find((end) => rest.endsWith(end));
  if (!mark) return statement;
  const before = rest.slice(0, -mark.length);
  // The marks may stand directly after the end of the message, as in `A->B--++`.
  return /[ \t\p{L}\p{M}\p{N}_"\]?]$/u.test(before) && /[<>\\/]/.test(before) ? before : statement;
}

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
    let line = cursor.text.trim();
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
    const block = BLOCK.exec(line);
    if (block) {
      until = new RegExp(`^end ?${block[1] ?? block[2]}$`);
      continue;
    }
    // In a text with blocks, what follows the word of one is its label, whatever it looks like.
    if (hasBlocks && SEQUENCE_BLOCK.test(line)) continue;
    if (SEPARATOR.test(line)) continue;
    if (SEQUENCE_ARROW.test(line)) {
      isSequence ??= { kind: 'sequence', line: at(cursor) };
      continue;
    }
    line = line.replace(CLASS_MARK, '');
    TITLE_ARROW.lastIndex = 'title'.length;
    if (/^title[ \t]/.test(line) && !TITLE_ARROW.test(line)) continue;
    WORD.lastIndex = 0;
    let word = WORD.exec(line)?.[0] ?? '';
    ARROW_AHEAD.lastIndex = word.length;
    if (word && ARROW_AHEAD.test(line)) word = '';
    // Neither a member, a color nor an address is the `:` before the text of a note.
    const unlinked = line.replace(QUOTED_OR_LINK, (found) => (found.startsWith('"') ? found : ''));
    const plain = unlinked.replace(MEMBER, '');
    // Only a sequence diagram has these, also one without a message.
    if (SEQUENCE_ONLY.test(line)) isSequence ??= { kind: 'sequence', line: at(cursor) };
    if (word === 'note' || word === 'hnote' || word === 'rnote') {
      const text = plain.replace(/#[^\s:]*(?::[^\s;]+(?:;:[^\s;]+)*;?)?(?=\s|$)/g, '');
      if (!text.includes(':') && !text.includes('"')) until = /^end ?[hr]?note$/;
      continue;
    }
    if (word === 'ref' && SEQUENCE_ONLY.test(line) && !line.includes(':')) {
      until = /^end ?ref$/;
      continue;
    }
    if (word === 'skinparam') {
      depth = skinparamDepth(line);
      continue;
    }
    const other =
      OTHER.has(word) ||
      (word === 'entity' && line.endsWith('{')) ||
      (/^(?:\[|\(|:|===)/.test(line) && !PAIR.test(line));
    if (other) return { kind: 'other', line: at(cursor) };
    if (CLASS.has(word)) {
      isClass ??= { kind: 'class', line: at(cursor) };
      if (line.endsWith('{')) until = /^\}$/;
      continue;
    }
    if (word === 'package' || word === 'namespace') continue;
    // What follows a colon is a text.
    const [written = ''] = plain.replace(/"[^"]*"/g, '""').split(':', 1);
    const statement = withoutLifelines(written);
    const member = unlinked.search(MEMBER);
    // A `::` in the text of a message, as in `A -> B : X::run()`, is no member an arrow ends at.
    const hasMember =
      member >= 0 &&
      !unlinked
        .slice(0, member)
        .replace(/"[^"]*"/g, '""')
        .includes(':');
    if (DIRECTED.test(statement) || (hasMember && /[-.]/.test(statement))) {
      isClass ??= { kind: 'class', line: at(cursor) };
      continue;
    }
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
