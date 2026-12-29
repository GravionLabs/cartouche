// A reader of our own for Mermaid's `flowchart`; the package `mermaid` is for tests only. It reads
// foreign text: every step goes forward, and all it throws is a `DiagramFormatError` with a
// position. What Cartouche has no place for is left out and named in a note, so that nothing is left
// out silently. docs/specs/flowchart-format.md says what is read how.

import {
  clean,
  ids,
  MermaidSource,
  mermaidKeyword,
} from '@gravionlabs/cartouche-drawing/mermaid-source';
import {
  DiagramFormatError,
  type Direction,
  type Imported,
  type Importer,
  readYaml,
} from '@gravionlabs/cartouche-format';
import { describeFlowchart } from './describe';
import { LINE_START, readLink, type ReadLink } from './mermaid-links';
import { readBrackets, type ReadShape, shapeNamed } from './mermaid-shapes';
import { type Subgraph, Subgraphs } from './mermaid-subgraphs';
import {
  BLANK,
  type RawText,
  readText,
  shownText,
  type SourceLine,
  SPACES,
  TextCursor,
} from './mermaid-text';
import {
  FLOWCHART_KIND,
  FLOWCHART_VERSION,
  type Flowchart,
  type FlowchartLine,
  type FlowchartNode,
} from './model';
import { linesIntoOwnGroup } from './rules';

/** Mermaid flowcharts as an importer of the kind. It reads the first of the files it gets. */
export const flowchartMermaidImporter: Importer<Flowchart> = {
  id: 'mermaid',
  label: 'Mermaid',
  filePatterns: ['*.mmd', '*.mermaid'],
  accepts: ([file]) => /^(?:flowchart(?:-elk)?|graph)$/.test(mermaidKeyword(file?.content ?? '')),
  import([file]) {
    if (!file) throw new DiagramFormatError('There is no file to read.');
    return readFlowchartMermaid(file.content, { name: file.name.replace(/\.[^.]*$/, '') });
  },
};

/** What is left out or read as something else, in the order the notes are given. */
const NOTES = {
  shapes: 'Shapes that Cartouche does not have become the nearest one.',
  icons: 'Icons and images are left out.',
  markdown: 'Markdown formatting in texts is left out.',
  styles: 'Styles are left out.',
  classes: 'Classes are left out.',
  clicks: 'Links and callbacks are left out.',
  directions: 'Directions other than that of the flowchart are left out.',
  lengths: 'Lengths of lines are left out.',
  ends: 'Crosses and circles at the ends of lines become arrows.',
  invisible: 'Invisible lines are left out.',
  ownGroup: 'Lines between a subgraph and something inside it are left out.',
  settings: 'Directives and settings of Mermaid are left out.',
} as const;
type Note = keyof typeof NOTES;

const DIRECTIONS: Readonly<Record<string, Direction>> = {
  TB: 'top-bottom',
  TD: 'top-bottom',
  v: 'top-bottom',
  BT: 'bottom-top',
  '^': 'bottom-top',
  LR: 'left-right',
  '>': 'left-right',
  RL: 'right-left',
  '<': 'right-left',
};

/** `&` on both sides of a line makes as many lines as the product of the nodes. */
const MAX_LINES = 10_000;
/** The id of a line repeats those of its ends only when they are short. */
const MAX_ENDS_IN_ID = 100;

// All patterns are sticky and cannot backtrack far.
const HEADER = /(flowchart(-elk)?|graph)(?=[\s;]|$)/y;
const DIRECTION = /[^\s;]+/y;
const BETWEEN = /[\s;]*/y;
const ACC_TITLE = /accTitle\s*:\s*/y;
const ACC_DESCR = /accDescr\s*:\s*/y;
const ACC_DESCR_BLOCK = /accDescr\s*\{/y;
const REST_OF_LINE = /[^\n]*/y;
const SUBGRAPH = /subgraph(?=[\s;]|$)/y;
const SUBGRAPH_NAME = /[^\n;[\](){}|"<>]*/y;
const END = /end(?=[\s;]|$)/y;
const INNER_DIRECTION = /direction[^\S\n]+(?:TB|TD|BT|LR|RL)(?=[\s;]|$)/y;
const LEFT_OUT = /(style|linkStyle|classDef|class|click)[^\S\n]+/y;
/** What a statement that is left out is about, and that there is more. */
const SUBJECT = /([^\s;"<=-][^\s;]*)[^\S\n]+(?=[^\s;])/y;
/** The rest of a statement; a `;` in quotes does not end it. */
const REST = /(?:[^\n;"]|"[^"\n]*")*/y;
/**
 * A part of the name of a node, as Mermaid splits it: a line can start after each. Signs that
 * Mermaid does not know in a name are taken too.
 */
const NAME_PART =
  /[0-9]+|(?:[A-Za-z0-9!#$%&'*+.`?\\_/]|=(?!=)|-(?![>.-]))+|:(?!::)|,|[^\p{ASCII}\s]+/uy;
const AND = /[^\S\n]+&[^\S\n]+/y;
/** Where the name of a line can stand: it ends at the last `@` in here that starts no data. */
const LINE_NAME_RUN = /[^\s"[\](){}|]+/y;
const DATA = /[^\S\n]*@\{/y;
const DATA_PART = /[^}"]*/y;

interface NodeDraft {
  readonly key: string;
  text?: RawText;
  shape?: ReadShape;
}

interface LineDraft extends ReadLink {
  readonly name?: string;
  readonly from: string;
  readonly to: string;
}

class Reader extends MermaidSource {
  private readonly found = new Set<Note>();
  private readonly nodes = new Map<string, NodeDraft>();
  /** Nodes and subgraphs in the order the text first has them. */
  private readonly order: (NodeDraft | Subgraph)[] = [];
  private readonly links: LineDraft[] = [];
  private readonly lineNames = new Set<string>();
  /** The run of signs last searched for the name of a line, and where the name ends in it. */
  private nameRun = { start: 0, end: 0, at: -1 };
  private direction?: Direction;
  private description = '';

  protected settings(): void {
    this.found.add('settings');
  }

  read(fallback: string): Imported<Flowchart> {
    const cursor = new TextCursor(this.source());
    const subgraphs = new Subgraphs(cursor);
    this.header(cursor);
    while (true) {
      cursor.match(BETWEEN);
      if (cursor.atEnd) break;
      this.statement(cursor, subgraphs);
    }
    const unclosed = subgraphs.unclosed();
    if (unclosed) cursor.fail('The "end" of the subgraph is missing', unclosed.at);
    const model = this.model(subgraphs, fallback);
    const notes = (Object.keys(NOTES) as Note[])
      .filter((note) => this.found.has(note))
      .map((note) => NOTES[note]);
    return { model, notes };
  }

  /** The lines after the settings, without comments. */
  private source(): SourceLine[] {
    const first = this.line();
    if (first?.text.trim() === '---') this.frontmatter(first);
    else if (first) this.next = first.line - 1;
    const lines: SourceLine[] = [];
    while (this.next < this.lines.length) {
      const { text, line } = this.load();
      if (!/^\s*%%/.test(text)) lines.push({ text, line });
    }
    return lines.length > 0 ? lines : [{ text: '', line: this.lines.length }];
  }

  private header(cursor: TextCursor): void {
    cursor.match(BLANK);
    const keyword = cursor.match(HEADER);
    if (!keyword) cursor.fail('A "flowchart" or "graph" is expected here');
    if (keyword[2]) this.settings();
    cursor.match(SPACES);
    const start = cursor.at;
    const direction = cursor.match(DIRECTION)?.[0];
    if (direction !== undefined) {
      if (!Object.hasOwn(DIRECTIONS, direction)) {
        cursor.fail('A direction is TB, TD, BT, LR or RL', start);
      }
      this.direction = DIRECTIONS[direction];
    }
    this.separator(cursor);
  }

  /** What follows a statement: a new line, a `;` or the end of the text. */
  private separator(cursor: TextCursor): void {
    cursor.match(SPACES);
    if (cursor.atEnd || '\n;'.includes(cursor.text[cursor.at]!)) return;
    if (cursor.text.startsWith('%%', cursor.at)) {
      cursor.fail('A comment stands on a line of its own');
    }
    if (cursor.text.startsWith('->', cursor.at)) cursor.fail('An arrow is written as "-->"');
    cursor.fail('Unexpected text');
  }

  private statement(cursor: TextCursor, subgraphs: Subgraphs): void {
    const start = cursor.at;
    if (cursor.match(ACC_TITLE)) {
      this.title = clean(cursor.match(REST_OF_LINE)![0]);
    } else if (cursor.match(ACC_DESCR)) {
      this.description = clean(cursor.match(REST_OF_LINE)![0]);
    } else if (cursor.match(ACC_DESCR_BLOCK)) {
      const end = cursor.text.indexOf('}', cursor.at);
      if (end < 0) cursor.fail('The "}" of "accDescr" is missing', start);
      const lines = cursor.text.slice(cursor.at, end).split('\n');
      this.description = clean(lines.map((line) => line.trim()).join('\n'));
      cursor.at = end + 1;
    } else if (cursor.match(SUBGRAPH)) {
      this.subgraph(cursor, subgraphs, start);
    } else if (cursor.match(END)) {
      if (!subgraphs.end()) cursor.fail('There is no subgraph for this "end" to close', start);
    } else if (cursor.match(INNER_DIRECTION)) {
      this.found.add('directions');
      this.separator(cursor);
    } else {
      const word = cursor.match(LEFT_OUT)?.[1];
      if (word === undefined) this.chain(cursor, subgraphs);
      else this.leftOut(cursor, word, start);
    }
  }

  /** `subgraph name [title]`, or a title alone, which is the name too when it is one word. */
  private subgraph(cursor: TextCursor, subgraphs: Subgraphs, at: number): void {
    cursor.match(SPACES);
    let name: RawText = { raw: '' };
    if (cursor.text[cursor.at] === '"') {
      name = readText(cursor, SUBGRAPH_NAME);
      cursor.match(SPACES);
    } else {
      name = { raw: cursor.match(SUBGRAPH_NAME)![0] };
    }
    const bracket = cursor.at;
    const titled = cursor.text[bracket] === '[' ? readBrackets(cursor) : undefined;
    if (titled && titled.shape !== 'process') {
      cursor.fail('The title of a subgraph is written as [title]', bracket);
    }
    this.separator(cursor);
    const key = name.raw.trim();
    const title = titled?.text ?? (key ? name : undefined);
    const subgraph: Subgraph = {
      // As Mermaid, for which even a space at the end makes a title of the name.
      ...(key && (titled || !/\s/.test(name.raw)) && { key }),
      ...(title && { title }),
      at,
      members: new Set(),
    };
    subgraphs.start(subgraph);
    this.order.push(subgraph);
  }

  /** Styles, classes and clicks. */
  private leftOut(cursor: TextCursor, word: string, start: number): void {
    const subject = cursor.match(SUBJECT)?.[1];
    if (subject === undefined) cursor.fail(`This is no statement with "${word}"`, start);
    this.found.add(word === 'click' ? 'clicks' : word.startsWith('class') ? 'classes' : 'styles');
    // Mermaid shows a node that only has a style.
    if (word === 'style') this.node(subject);
    cursor.match(REST);
    this.separator(cursor);
  }

  /** `a & b --> c -- text --> d`, or nodes without a line. */
  private chain(cursor: TextCursor, subgraphs: Subgraphs): void {
    let from = this.group(cursor, subgraphs);
    while (true) {
      const start = cursor.at;
      const blank = cursor.match(BLANK)![0];
      // Only the line itself may stand on the next line, not its name.
      const name = blank.includes('\n') ? undefined : this.lineName(cursor);
      const link = readLink(cursor);
      if (!link) {
        if (name !== undefined) cursor.fail('A line is expected after its name');
        cursor.at = start;
        break;
      }
      const at = cursor.at;
      const to = this.group(cursor, subgraphs);
      if (this.links.length + from.length * to.length > MAX_LINES) {
        cursor.fail(`The flowchart has more than ${MAX_LINES} lines`, at);
      }
      this.connect(from, to, link, name);
      from = to;
    }
    this.separator(cursor);
  }

  /**
   * The name of a line, `e1@`, at the cursor. Text without white space is one run with many nodes, so
   * each run is searched only once.
   */
  private lineName(cursor: TextCursor): string | undefined {
    const start = cursor.at;
    if (start < this.nameRun.start || start >= this.nameRun.end) {
      const run = cursor.match(LINE_NAME_RUN)?.[0];
      if (run === undefined) return undefined;
      const end = cursor.at;
      cursor.at = start;
      // Only the last sign of a run can have a bracket or a quote after it.
      const next = cursor.text[end];
      const data = next === undefined || next === '{' || next === '"';
      const at = (data ? run.slice(0, -1) : run).lastIndexOf('@');
      this.nameRun = { start, end, at: start + at };
    }
    const { at } = this.nameRun;
    if (at <= start) return undefined;
    cursor.at = at + 1;
    return cursor.text.slice(start, at);
  }

  private connect(
    from: readonly string[],
    to: readonly string[],
    link: ReadLink,
    name: string | undefined,
  ): void {
    if (link.long) this.found.add('lengths');
    if (link.marked) this.found.add('ends');
    // Of several lines Mermaid gives the name to the one of the last node to the first.
    const named = name !== undefined && !this.lineNames.has(name);
    if (named) this.lineNames.add(name);
    from.forEach((start, i) =>
      to.forEach((end, j) => {
        const own = named && i === from.length - 1 && j === 0;
        this.links.push({ ...link, ...(own && { name }), from: start, to: end });
      }),
    );
  }

  /** The names of nodes joined with `&`. */
  private group(cursor: TextCursor, subgraphs: Subgraphs): string[] {
    const keys: string[] = [];
    do {
      const key = this.vertex(cursor, subgraphs);
      if (key !== undefined) keys.push(key);
    } while (cursor.match(AND));
    return keys;
  }

  /** One node with its shape, class and data; nothing when the data is about a line. */
  private vertex(cursor: TextCursor, subgraphs: Subgraphs): string | undefined {
    const start = cursor.at;
    const key = nodeName(cursor);
    if (!key) cursor.fail('The name of a node is expected here', start);
    if (key === 'end') cursor.fail('"end" closes a subgraph and is no name of a node', start);
    const brackets = readBrackets(cursor);
    if (cursor.take(':::')) {
      if (!nodeName(cursor)) cursor.fail('The name of a class is expected here');
      this.found.add('classes');
    }
    const at = cursor.at;
    const data = cursor.match(DATA) ? this.data(cursor, at) : undefined;
    if (data && (this.lineNames.has(key) || subgraphs.get(key))) {
      if (Object.keys(data).length > 0) this.settings();
      if (this.lineNames.has(key)) return undefined;
    }
    const node = this.node(key);
    subgraphs.mention(key);
    if (brackets) {
      const { text, ...shape } = brackets;
      Object.assign(node, { text, shape });
    }
    if (data && !subgraphs.get(key)) this.apply(data, node);
    return key;
  }

  private node(key: string): NodeDraft {
    let node = this.nodes.get(key);
    if (!node) {
      node = { key };
      this.nodes.set(key, node);
      this.order.push(node);
    }
    return node;
  }

  /** What stands in `@{ … }`, which is YAML. */
  private data(cursor: TextCursor, start: number): Readonly<Record<string, unknown>> {
    const parts: string[] = [];
    while (!cursor.take('}')) {
      parts.push(cursor.match(DATA_PART)![0]);
      if (cursor.text[cursor.at] !== '"') {
        if (cursor.atEnd) cursor.fail('The "}" is missing', start);
        continue;
      }
      const end = cursor.text.indexOf('"', cursor.at + 1);
      if (end < 0) cursor.fail('The closing quote is missing');
      parts.push(cursor.text.slice(cursor.at, end + 1).replace(/\n\s*/g, '<br/>'));
      cursor.at = end + 1;
    }
    const text = parts.join('');
    try {
      const data = readYaml(text.includes('\n') ? `${text}\n` : `{\n${text}\n}`) ?? {};
      if (typeof data === 'object' && !Array.isArray(data)) return data as Record<string, unknown>;
    } catch (error) {
      if (!(error instanceof DiagramFormatError)) throw error;
    }
    return cursor.fail('What stands between "@{" and "}" is no list of "name: value"', start);
  }

  private apply(data: Readonly<Record<string, unknown>>, node: NodeDraft): void {
    const { shape, label, labelType, icon, img, form, pos, w, h, constraint, ...others } = data;
    if (typeof shape === 'string' && shape) node.shape = shapeNamed(shape);
    if (label !== undefined && label !== null && label !== '' && typeof label !== 'object') {
      const markdown = labelType !== 'string' && labelType !== 'text';
      node.text = { raw: String(label as string | number | boolean), markdown };
    }
    if (icon || img) this.found.add('icons');
    const image = [form, pos, w, h, constraint].some((value) => value !== undefined);
    if (Object.keys(others).length > 0 || (image && !icon && !img)) this.settings();
  }

  /** The text without what is left out of it, which is noted. */
  private shown(raw: RawText): string {
    const { text, icons, emphasis } = shownText(raw);
    if (icons) this.found.add('icons');
    if (emphasis) this.found.add('markdown');
    return text;
  }

  /** A node always has a text: where only an icon was, its name, and a space that does not break. */
  private textOf(raw: RawText | undefined, key: string): string {
    if (!raw) return key;
    return this.shown(raw) || (raw.raw.trim() ? key : '\u00a0');
  }

  private model(subgraphs: Subgraphs, fallback: string): Flowchart {
    const id = ids();
    const parents = subgraphs.parents();
    const nodes = this.order.flatMap((draft): FlowchartNode[] => {
      const key = draft.key!;
      const parent = parents.has(key) ? { parent: parents.get(key)! } : {};
      const subgraph = subgraphs.get(key);
      if ('members' in draft) {
        // Another one of the same name only adds to the first.
        if (subgraph !== draft) return [];
        return [{ id: id(key), type: 'group', text: this.textOf(draft.title, key), ...parent }];
      }
      if (subgraph) return [];
      if (draft.shape?.nearest) this.found.add('shapes');
      const shape = draft.shape?.shape ?? 'process';
      return [
        {
          id: id(key),
          type: 'node',
          ...(shape !== 'process' && { shape }),
          text: this.textOf(draft.text, key),
          ...parent,
        },
      ];
    });
    const drawn = this.links.filter(({ invisible }) => !invisible);
    if (drawn.length < this.links.length) this.found.add('invisible');
    const all = drawn.map(({ name, from, to, text, style, arrow }): FlowchartLine => {
      const short = from.length + to.length <= MAX_ENDS_IN_ID;
      const shown = text && this.shown(text);
      return {
        id: id(name ?? (short ? `${from}-${to}` : 'line')),
        from,
        to,
        ...(shown && { text: shown }),
        ...(style && { style }),
        ...(arrow && { arrow }),
      };
    });
    const intoOwnGroup = new Set(linesIntoOwnGroup(nodes, all));
    if (intoOwnGroup.size > 0) this.found.add('ownGroup');
    const lines = all.filter((line) => !intoOwnGroup.has(line));
    const description = withoutSummary(this.description, { nodes, lines });
    return {
      kind: FLOWCHART_KIND,
      version: FLOWCHART_VERSION,
      name: this.title || fallback || 'Untitled',
      ...(description && { description }),
      // From top to bottom is what a flowchart without a direction has.
      ...(this.direction && this.direction !== 'top-bottom' && { direction: this.direction }),
      nodes,
      lines,
    };
  }
}

/** The name at the cursor; empty when there is none. */
function nodeName(cursor: TextCursor): string {
  const start = cursor.at;
  while (cursor.match(NAME_PART)) {
    const at = cursor.at;
    if (cursor.match(LINE_START)) {
      cursor.at = at;
      break;
    }
  }
  return cursor.text.slice(start, cursor.at);
}

const WHITE = /\s+/g;

/** The number in a name of the writer, `n12`; 0 for any other name. */
const numberOf = ({ id }: FlowchartNode): number => Number(/^n(\d+)$/.exec(id)?.[1] ?? 0);

/**
 * The description without the sentences on what is drawn, which the writer ends it with. White space
 * does not count: the writer changes it.
 */
function withoutSummary(description: string, drawn: Pick<Flowchart, 'nodes' | 'lines'>): string {
  const written = description.replace(WHITE, '');
  // The summary repeats the texts of the ends in each line, so it is only made when it can fit.
  const lengths = new Map(drawn.nodes.map(({ id, text }) => [id, text.replace(WHITE, '').length]));
  const least = drawn.lines.reduce(
    (sum, { from, to }) => sum + lengths.get(from)! + lengths.get(to)!,
    0,
  );
  if (least > written.length) return description;
  const summary = describeFlowchart({
    kind: FLOWCHART_KIND,
    version: FLOWCHART_VERSION,
    name: '',
    // The writer numbers the nodes in their order, but writes those of a subgraph together.
    nodes: [...drawn.nodes].sort((a, b) => numberOf(a) - numberOf(b)),
    lines: drawn.lines,
  }).replace(WHITE, '');
  if (!written.endsWith(summary)) return description;
  let left = written.length - summary.length;
  let end = 0;
  for (; left > 0; end++) if (!/\s/.test(description[end]!)) left--;
  return description.slice(0, end);
}

/**
 * A flowchart from the Mermaid text of a `flowchart` or `graph`. `name` is the name of the flowchart
 * when the text has no title. The notes say what Cartouche has no place for, once per kind of thing.
 *
 * @throws DiagramFormatError with the line and column in `range`
 */
export function readFlowchartMermaid(
  text: string,
  { name: fallback = '' }: { readonly name?: string } = {},
): Imported<Flowchart> {
  return new Reader(text).read(fallback);
}
