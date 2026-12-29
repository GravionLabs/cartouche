// A reader of our own for Mermaid's `mindmap`; the package `mermaid` is for tests only. It reads
// foreign text: every step goes forward, and all it throws is a `DiagramFormatError` with a
// position. What Cartouche has no place for is left out and named in a note, so that nothing is left
// out silently. A line is read as Mermaid's lexer reads it: its indentation is the number of white
// space characters in front, and a node hangs below the last one before it that is indented less.

import { DiagramFormatError, type Imported, type Importer } from '@gravionlabs/cartouche-format';
import {
  clean,
  Cursor,
  MermaidSource,
  mermaidKeyword,
} from '@gravionlabs/cartouche-drawing/mermaid-source';
import {
  MAX_BRANCH_LEVELS,
  MIND_MAP_KIND,
  MIND_MAP_VERSION,
  type MindMap,
  type MindMapNode,
} from './model';

/** Mermaid mind maps as an importer of the kind. It reads the first of the files it gets. */
export const mindMapMermaidImporter: Importer<MindMap> = {
  id: 'mermaid',
  label: 'Mermaid',
  filePatterns: ['*.mmd', '*.mermaid'],
  accepts: ([file]) => mermaidKeyword(file?.content ?? '') === 'mindmap',
  import([file]) {
    if (!file) throw new DiagramFormatError('There is no file to read.');
    return readMindMapMermaid(file.content, { name: file.name.replace(/\.[^.]*$/, '') });
  },
};

/** What is left out, in the order the notes are given. */
const NOTES = {
  shapes: 'Shapes of nodes are left out; their text is kept.',
  icons: 'Icons are left out.',
  classes: 'Classes are left out.',
  markdown: 'Markdown formatting in texts is left out.',
  settings: 'Directives and settings of Mermaid are left out.',
} as const;
type Note = keyof typeof NOTES;

// All patterns are sticky, or search forward only, and cannot backtrack.
const INDENT = /\s*/y;
/** A line that says nothing: it is blank or a comment. */
const SILENT = /^\s*(?:%%(?!\{).*)?$/s;
/** The name of a node, or its text when no shape follows. */
const NAME = /[^([){}]+/y;
/** How a shape starts, in the order Mermaid tries them. */
const OPEN = /-\)|\(-|\)\)|\)|\(\(|\{\{|\(|\[/y;
/** How a shape ends; Mermaid takes any end for any start. */
const CLOSE = /\)\)|\)|\]|\}\}|\(-|-\)|\(\(|\(/y;
/** The first character that can end a text without quotes. */
const TEXT_END = /[)\]}(]/g;
const QUOTE = /"/g;
const MARKDOWN_END = /[`"]/g;
const PARENTHESIS = /\)/g;

interface Draft extends MindMapNode {
  readonly children: Draft[];
}

interface Open {
  readonly node: Draft;
  readonly indent: number;
}

class Reader extends MermaidSource {
  /** The node before and those it lies in, the root first. */
  private readonly path: Open[] = [];
  private root?: Draft;
  private count = 0;
  private readonly found = new Set<Note>();

  protected settings(): void {
    this.found.add('settings');
  }

  read(fallback: string): Imported<MindMap> {
    this.header();
    while (this.next < this.lines.length) {
      const cursor = this.load();
      if (SILENT.test(cursor.text)) continue;
      cursor.at = 0;
      this.statement(cursor, cursor.match(INDENT)![0].length);
    }
    if (!this.root) this.failAtEnd('The mind map has no node');
    const model: MindMap = {
      kind: MIND_MAP_KIND,
      version: MIND_MAP_VERSION,
      name: this.title || fallback || 'Untitled',
      root: this.root,
    };
    const notes = (Object.keys(NOTES) as Note[])
      .filter((note) => this.found.has(note))
      .map((note) => NOTES[note]);
    return { model, notes };
  }

  /** `mindmap`, after which the first node may stand on the same line. */
  private header(): void {
    let cursor = this.line();
    if (cursor && cursor.text.trim() === '---') {
      this.frontmatter(cursor);
      cursor = this.line();
    }
    if (!cursor) this.failAtEnd('There is no "mindmap"');
    const start = cursor.at;
    if (!cursor.keyword('mindmap')) cursor.fail('A "mindmap" is expected here', start);
    if (SILENT.test(cursor.text.slice(cursor.at))) return;
    this.statement(cursor, cursor.at - start - 'mindmap'.length);
  }

  /** A node, or the icon or class of the node before. */
  private statement(cursor: Cursor, indent: number): void {
    if (cursor.take(':::')) {
      this.found.add('classes');
      cursor.rest();
      return;
    }
    const start = cursor.at;
    if (cursor.take('::icon(')) {
      const rest = this.until(cursor, PARENTHESIS, start, 'The ")" of the icon is missing');
      rest.cursor.at += 1;
      this.found.add('icons');
      this.end(rest.cursor);
      return;
    }
    this.node(cursor, indent);
  }

  private node(cursor: Cursor, indent: number): void {
    const start = cursor.at;
    const line = cursor.line;
    const name = cursor.match(NAME)?.[0];
    const shape = cursor.at;
    let text: string;
    let last = cursor;
    if (cursor.match(OPEN)) {
      this.found.add('shapes');
      ({ text, cursor: last } = this.shaped(cursor, shape));
    } else {
      if (name === undefined) cursor.fail('A node is expected here', start);
      text = clean(name);
    }
    this.end(last);
    this.add(text, indent, new Cursor(this.lines[line - 1]!, line), start);
  }

  /** What stands between the start of a shape, which is at `start`, and its end. */
  private shaped(cursor: Cursor, start: number): { text: string; cursor: Cursor } {
    const open = 'The node is not closed';
    let found: { text: string; cursor: Cursor };
    let quoted = false;
    let markdown = false;
    if (cursor.take('"`')) {
      markdown = true;
      found = this.until(cursor, MARKDOWN_END, start, open);
      if (!found.cursor.take('`"')) found.cursor.fail('The closing `" is expected');
    } else if (cursor.take('"')) {
      quoted = true;
      found = this.until(cursor, QUOTE, start, open);
      found.cursor.at += 1;
    } else {
      found = this.until(cursor, TEXT_END, start, open);
    }
    const raw = found.text;
    const at = found.cursor.at;
    if (raw === '') found.cursor.fail('The text of the node is missing', at);
    if (!found.cursor.match(CLOSE)) {
      // A quoted text may end on a later line than it began, but its shape ends right after it.
      found.cursor.fail('The end of the shape is expected', at);
    }
    if (markdown) this.found.add('markdown');
    let text = lines(markdown ? unformatted(raw) : raw);
    // A node needs a text; one of only spaces is one that does not break, as the writer has it.
    if (!text) {
      if (!quoted && !markdown) found.cursor.fail('The text of the node is missing', at);
      text = '\u00a0';
    }
    return { text, cursor: found.cursor };
  }

  /**
   * The text from the cursor to the first match of `end`, which may stand on a later line; comment
   * lines between are no part of it. The cursor returned stands at the match.
   */
  private until(
    cursor: Cursor,
    end: RegExp,
    start: number,
    missing: string,
  ): { text: string; cursor: Cursor } {
    const parts: string[] = [];
    let current = cursor;
    let from = cursor.at;
    while (true) {
      end.lastIndex = from;
      const match = end.exec(current.text);
      if (match) {
        parts.push(current.text.slice(from, match.index));
        current.at = match.index;
        return { text: parts.join('\n'), cursor: current };
      }
      parts.push(current.text.slice(from));
      do {
        if (this.next >= this.lines.length) cursor.fail(missing, start);
        current = this.load();
      } while (/^\s*%%(?!\{)/.test(current.text));
      from = 0;
    }
  }

  private add(text: string, indent: number, line: Cursor, at: number): void {
    const node: Draft = { id: `n${this.count++}`, text, children: [] };
    while (this.path.length > 0 && this.path.at(-1)!.indent >= indent) this.path.pop();
    const parent = this.path.at(-1);
    if (!parent) {
      if (this.root) {
        line.fail('A mind map has one root; this node is not indented more than it', at);
      }
      this.root = node;
    } else {
      if (this.path.length > MAX_BRANCH_LEVELS) {
        line.fail(`A mind map has at most ${MAX_BRANCH_LEVELS} levels of branches`, at);
      }
      parent.node.children.push(node);
    }
    this.path.push({ node, indent });
  }
}

/** The text with each of its lines trimmed; `<br>` breaks a line, as Mermaid draws it. */
function lines(raw: string): string {
  return clean(
    raw
      .replace(/<br\s?\/?>/gi, '\n')
      .split('\n')
      .map((line) => line.trim())
      .join('\n'),
  );
}

const WORD = /[\p{L}\p{N}]/u;

/**
 * A Markdown string without the marks of emphasis: a run of `*` or `_` and the next run like it
 * that can close it. Each run is looked at once, so that the time grows linearly.
 */
function unformatted(value: string): string {
  const open = new Map<string, number[]>();
  const marks: { readonly from: number; readonly to: number }[] = [];
  for (const { 0: run, index } of value.matchAll(/\*+|_+/g)) {
    const before = value[index - 1] ?? ' ';
    const after = value[index + run.length] ?? ' ';
    // `snake_case` is a word, not emphasis.
    const within = run.startsWith('_') && WORD.test(before) && WORD.test(after);
    if (within) continue;
    const waiting = open.get(run) ?? [];
    if (!/\s/.test(before) && waiting.length > 0) {
      const from = waiting.pop()!;
      marks.push({ from, to: from + run.length }, { from: index, to: index + run.length });
    } else if (!/\s/.test(after)) {
      waiting.push(index);
      open.set(run, waiting);
    }
  }
  marks.sort((a, b) => a.from - b.from);
  const kept: string[] = [];
  let at = 0;
  for (const { from, to } of marks) {
    kept.push(value.slice(at, from));
    at = to;
  }
  kept.push(value.slice(at));
  return kept.join('');
}

/**
 * A mind map from the Mermaid text of a `mindmap`. `name` is the name of the mind map when the text
 * has no title. The notes say what Cartouche has no place for, once per kind of thing.
 *
 * @throws DiagramFormatError with the line and column in `range`
 */
export function readMindMapMermaid(
  text: string,
  { name = '' }: { readonly name?: string } = {},
): Imported<MindMap> {
  return new Reader(text).read(name);
}
