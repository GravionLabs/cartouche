// A reader of our own for Mermaid's `erDiagram`; the package `mermaid` is for tests only. It reads
// foreign text: every step goes forward, so that the time grows linearly with the input, and all it
// throws is a `DiagramFormatError` with a position.

import {
  DiagramFormatError,
  type Direction,
  type Imported,
  type Importer,
} from '@gravionlabs/cartouche-format';
import {
  clean,
  Cursor,
  decode,
  generics,
  ids,
  MermaidSource,
  mermaidKeyword,
} from '@gravionlabs/cartouche-drawing/mermaid-source';
import { describeErDiagram } from './describe';
import { NO_TYPE, safeWordKey } from './mermaid';
import {
  type Attribute,
  type Cardinality,
  ER_DIAGRAM_KIND,
  ER_DIAGRAM_VERSION,
  type ErDiagram,
} from './model';

export const ER_MERMAID_FILE_PATTERNS = ['*.mmd', '*.mermaid'] as const;

/** Mermaid entity-relationship diagrams as an importer of the kind. It reads the first file it gets. */
export const erDiagramMermaidImporter: Importer<ErDiagram> = {
  id: 'mermaid',
  label: 'Mermaid',
  filePatterns: ER_MERMAID_FILE_PATTERNS,
  accepts: ([file]) => mermaidKeyword(file?.content ?? '') === 'erDiagram',
  import([file]) {
    if (!file) throw new DiagramFormatError('There is no file to read.');
    return readErDiagramMermaid(file.content, { name: file.name.replace(/\.[^.]*$/, '') });
  },
};

/** What is left out or read as something else, in the order the notes are given. */
const NOTES = {
  styles: 'Styles are left out.',
  settings: 'Settings of Mermaid are left out.',
  subgraphs: 'Subgraphs are left out; their entities are kept.',
  subgraphRelationships: 'Relationships of subgraphs are left out.',
  comments: 'Comments of attributes are left out.',
  parents: 'Parent markers (u) are read as exactly one.',
} as const;
type Note = keyof typeof NOTES;

const DIRECTIONS: Record<string, Direction> = {
  TB: 'top-bottom',
  BT: 'bottom-top',
  LR: 'left-right',
  RL: 'right-left',
};

/** The words and signs of Mermaid for the mark at an end of a line. */
const CARDINALITY_WORDS: Record<string, Cardinality | 'parent'> = {
  'one or zero': 'zero-or-one',
  'zero or one': 'zero-or-one',
  '|o': 'zero-or-one',
  'o|': 'zero-or-one',
  'one or more': 'many',
  'one or many': 'many',
  'many(1)': 'many',
  '1+': 'many',
  '}|': 'many',
  '|{': 'many',
  'zero or more': 'zero-or-many',
  'zero or many': 'zero-or-many',
  'many(0)': 'zero-or-many',
  many: 'zero-or-many',
  '0+': 'zero-or-many',
  '}o': 'zero-or-many',
  'o{': 'zero-or-many',
  'only one': 'one',
  one: 'one',
  '1': 'one',
  '||': 'one',
  u: 'parent',
};

// All patterns are sticky and cannot backtrack far: each tries a fixed number of words, or takes one
// run of characters.
const HEADER = /erDiagram(?![\w-])/y;
const CARDINALITY =
  /one or zero\b|one or more\b|one or many\b|1\+|\|o\b|zero or one\b|zero or more\b|zero or many\b|0\+|\}o\b|many\(0\)|many\(1\)|many\b|\}\||one\b|only one\b|1\b|\|\||o\||o\{|\|\{|u(?=[.\-|])/iy;
const LINE = /--|\.\.|\.-|-\.|optionally to\b|to\b/iy;
const QUOTED = /"([^"]*)"/y;
/** A name of an entity or a label without quotes. */
const WORD = /[\w*.\-\u0080-\u009f\u00a1-\ufefe\uff00-\uffff]+/y;
const IDS = /[^\s,:{"]+(?:[ \t]*,[ \t]*[^\s,:{"]+)*/y;
/** A type or name of an attribute. */
const ATTRIBUTE_WORD = /[*A-Za-z_\u00c0-\uffff][\w\-[\]().,*\u00c0-\uffff]*/y;
const BACKTICKED = /`([^`]*)`/y;
/** A type with a generic type, up to its first `~`. */
const GENERIC_HEAD = /[^\s"~{}]*~/y;
const KEY = /(?:PK|FK|UK)(?![\p{L}\p{N}_])/iuy;
const DIRECTION = /direction[ \t]+(TB|BT|RL|LR)(?![\p{L}\p{N}_])/iuy;
// A keyword of Mermaid only when nothing but a space follows: `end-user` is an entity.
const STYLE = /(?:style|classDef|class)(?=[ \t\u00a0])/iy;
const SUBGRAPH = /subgraph(?=[ \t\u00a0])/iy;
const END = /end(?=[ \t\u00a0]|$)/iy;
// Without the `:` or the `{` these are names of entities.
const ACC_TITLE = /accTitle[ \t\f\v\u00a0\ufeff]*:/iy;
const ACC_DESCR = /accDescr[ \t\f\v\u00a0\ufeff]*:/iy;
const ACC_DESCR_BLOCK = /accDescr[ \t\f\v\u00a0\ufeff]*\{/iy;
/** The comment that the writer puts above an entity. */
const COMMENT = /%% (.*)$/y;

interface DraftAttribute {
  readonly type: string;
  readonly name: string;
  readonly optional: boolean;
  readonly keys: ReadonlySet<string>;
  readonly comment: string;
}

interface Draft {
  readonly key: string;
  alias?: string;
  /** The comment above its declaration. */
  comment?: string;
  readonly attributes: DraftAttribute[];
}

interface Link {
  readonly from: string;
  readonly to: string;
  readonly label: string;
  readonly identifying: boolean;
  readonly cardinality: { readonly from: Cardinality; readonly to: Cardinality };
}

class Reader extends MermaidSource {
  private readonly entities = new Map<string, Draft>();
  private readonly links: Link[] = [];
  private readonly subgraphs: string[] = [];
  private readonly open: string[] = [];
  private readonly found = new Set<Note>();
  private direction?: Direction;
  private description = '';
  /** The comment on the line before the statement that is read. */
  private comment?: string | undefined;

  protected settings(): void {
    this.found.add('settings');
  }

  read(fallback: string): Imported<ErDiagram> {
    let cursor: Cursor | undefined = this.header();
    while (cursor) {
      while (!cursor.done() && !cursor.take('%%')) {
        cursor = this.statement(cursor);
        this.comment = undefined;
      }
      cursor = this.statementLine();
    }
    if (this.open.length > 0) this.failAtEnd('The "end" of a subgraph is missing');
    return { model: this.model(fallback), notes: this.notes() };
  }

  /** The next line with a statement; a comment directly above it is remembered. */
  private statementLine(): Cursor | undefined {
    this.comment = undefined;
    while (this.next < this.lines.length) {
      const cursor = this.load();
      if (cursor.done()) this.comment = undefined;
      else if (cursor.text.startsWith('%%', cursor.at)) this.comment = cursor.match(COMMENT)?.[1];
      else return cursor;
    }
    return undefined;
  }

  private header(): Cursor {
    let cursor = this.line();
    if (cursor && cursor.text.trim() === '---') {
      this.frontmatter(cursor);
      cursor = this.line();
    }
    if (!cursor) this.failAtEnd('There is no "erDiagram"');
    if (!cursor.match(HEADER)) cursor.fail('"erDiagram" is expected here');
    return cursor;
  }

  /** Reads one statement and returns the cursor behind it, which may be on a later line. */
  private statement(cursor: Cursor): Cursor {
    const start = cursor.at;
    const direction = cursor.match(DIRECTION);
    if (direction) {
      // A subgraph has a direction of its own.
      if (this.open.length === 0) this.direction = DIRECTIONS[direction[1]!.toUpperCase()];
      cursor.rest();
    } else if (cursor.match(STYLE)) {
      this.found.add('styles');
      cursor.rest();
    } else if (cursor.match(SUBGRAPH)) {
      cursor.space();
      this.open.push(this.name(cursor));
      this.found.add('subgraphs');
      // Its title.
      cursor.rest();
    } else if (cursor.match(END)) {
      const subgraph = this.open.pop();
      if (subgraph === undefined) cursor.fail('There is no subgraph to end', start);
      this.subgraphs.push(subgraph);
    } else if (cursor.match(ACC_TITLE)) {
      this.title = clean(cursor.rest());
    } else if (cursor.match(ACC_DESCR)) {
      this.description = clean(cursor.rest());
    } else if (cursor.match(ACC_DESCR_BLOCK)) {
      this.description = this.block(cursor);
      cursor = new Cursor('', this.next);
    } else {
      return this.entityOrRelationship(cursor);
    }
    return cursor;
  }

  /** The name of an entity, plain or in quotes. */
  private name(cursor: Cursor): string {
    const at = cursor.at;
    const quoted = cursor.match(QUOTED);
    const name = quoted ? quoted[1]! : cursor.match(WORD)?.[0];
    if (!name) {
      cursor.fail(
        cursor.text[at] === '"' && !quoted
          ? 'The closing quote is missing'
          : 'The name of an entity is expected',
        at,
      );
    }
    return name;
  }

  private declare(key: string): Draft {
    let draft = this.entities.get(key);
    if (!draft) {
      draft = { key, attributes: [] };
      this.entities.set(key, draft);
    }
    return draft;
  }

  /** `:::a,b`, which gives an entity classes of CSS. */
  private classes(cursor: Cursor): void {
    cursor.space();
    if (!cursor.take(':::')) return;
    cursor.space();
    if (!cursor.match(IDS)) cursor.fail('The name of a style is expected');
    this.found.add('styles');
    cursor.space();
  }

  private entityOrRelationship(cursor: Cursor): Cursor {
    const comment = this.comment;
    const key = this.name(cursor);
    cursor.space();
    let alias: string | undefined;
    if (cursor.take('[')) {
      cursor.space();
      alias = this.name(cursor);
      cursor.space();
      if (!cursor.take(']')) cursor.fail('A "]" is expected');
    }
    this.classes(cursor);
    const draft = this.declare(key);
    draft.alias ||= alias;
    const from = alias === undefined ? this.cardinality(cursor) : undefined;
    if (from) return this.relationship(cursor, key, from);
    draft.comment = comment ?? draft.comment;
    return cursor.take('{') ? this.attributes(draft, cursor) : cursor;
  }

  private cardinality(cursor: Cursor): Cardinality | undefined {
    const word = cursor.match(CARDINALITY)?.[0].toLowerCase();
    if (word === undefined) return undefined;
    const cardinality = CARDINALITY_WORDS[word]!;
    cursor.space();
    if (cardinality !== 'parent') return cardinality;
    this.found.add('parents');
    return 'one';
  }

  private relationship(cursor: Cursor, from: string, left: Cardinality): Cursor {
    const line = cursor.match(LINE)?.[0].toLowerCase();
    if (line === undefined) cursor.fail('A line is expected, such as "--" or ".."');
    cursor.space();
    const right = this.cardinality(cursor);
    if (!right) cursor.fail('A cardinality is expected, such as "||" or "o{"');
    const to = this.name(cursor);
    this.classes(cursor);
    if (!cursor.take(':')) cursor.fail('A ":" and the label are expected');
    cursor.space();
    const at = cursor.at;
    const quoted = this.quoted(cursor);
    const label = quoted?.value ?? cursor.match(WORD)?.[0];
    if (label === undefined) cursor.fail('A label is expected; "" is none', at);
    this.declare(from);
    this.declare(to);
    this.links.push({
      from,
      to,
      label: decode(label),
      identifying: line === '--' || line === 'to',
      cardinality: { from: left, to: right },
    });
    return quoted?.cursor ?? cursor;
  }

  /** The attributes between `{` and `}`, on as many lines as they take. */
  private attributes(draft: Draft, first: Cursor): Cursor {
    let cursor: Cursor = first;
    /** Goes to what comes next, on this line or a later one. */
    const forward = (): void => {
      while (cursor.done() || cursor.text.startsWith('%%', cursor.at)) {
        if (this.next >= this.lines.length) this.failAtEnd('The "}" of an entity is missing');
        cursor = this.load();
      }
    };
    for (forward(); !cursor.take('}'); forward()) {
      let { type, optional } = this.type(cursor);
      forward();
      // Mermaid has `type?` for an attribute that may be without a value.
      if (!optional && cursor.take('?')) {
        optional = true;
        forward();
      }
      const name = this.word(cursor, 'The name of an attribute is expected');
      forward();
      const keys = new Set<string>();
      let key = cursor.match(KEY);
      while (key) {
        keys.add(key[0].toUpperCase());
        forward();
        if (!cursor.take(',')) break;
        forward();
        key = cursor.match(KEY);
        if (!key) cursor.fail('PK, FK or UK is expected');
      }
      forward();
      let comment = '';
      const quoted = this.quoted(cursor);
      if (quoted) {
        comment = decode(quoted.value);
        cursor = quoted.cursor;
      }
      draft.attributes.push({ type, name, optional, keys, comment });
    }
    return cursor;
  }

  private word(cursor: Cursor, problem: string): string {
    const at = cursor.at;
    if (cursor.match(KEY)) cursor.fail(problem, at);
    const word = cursor.match(BACKTICKED)?.[1] ?? cursor.match(ATTRIBUTE_WORD)?.[0];
    if (!word) cursor.fail(problem, at);
    return word;
  }

  /**
   * A text in quotes, and the cursor behind it; nothing when no quote is at the cursor. It may go
   * on over later lines, which are joined with a space, without their comments, as Mermaid does.
   */
  private quoted(first: Cursor): { value: string; cursor: Cursor } | undefined {
    const at = first.at;
    if (!first.take('"')) return undefined;
    const parts: string[] = [];
    let cursor = first;
    let close = cursor.text.indexOf('"', cursor.at);
    while (close < 0) {
      parts.push(cursor.rest());
      if (this.next >= this.lines.length) first.fail('The closing quote is missing', at);
      cursor = this.load();
      if (cursor.text.startsWith('%%', cursor.at)) cursor.rest();
      close = cursor.text.indexOf('"', cursor.at);
    }
    parts.push(cursor.text.slice(cursor.at, close));
    cursor.at = close + 1;
    return { value: parts.filter(Boolean).join(' '), cursor };
  }

  /**
   * A type; `List~int~` is read as `List<int>`, with all that stands between the `~`. A `?` that
   * belongs to a generic type says that the attribute is optional.
   */
  private type(cursor: Cursor): { type: string; optional: boolean } {
    const start = cursor.at;
    if (!cursor.match(GENERIC_HEAD)) {
      return { type: this.word(cursor, 'The type of an attribute is expected'), optional: false };
    }
    let tildes = 1;
    let at = cursor.at;
    for (; at < cursor.text.length; at++) {
      const c = cursor.text[at]!;
      if (c === '~') tildes++;
      else if (c === '"' || (tildes % 2 === 0 && ' \t}'.includes(c))) break;
    }
    if (tildes % 2 !== 0) cursor.fail('The second "~" of the type is missing', start);
    cursor.at = at;
    const type = cursor.text.slice(start, at).trim();
    const optional = type.endsWith('?');
    return { type: generics(optional ? type.slice(0, -1) : type), optional };
  }

  private model(fallback: string): ErDiagram {
    const subgraphs = new Set(this.subgraphs);
    // Mermaid draws the subgraph where a relationship names it.
    const isSubgraph = (key: string) =>
      subgraphs.has(key) && this.entities.get(key)!.attributes.length === 0;
    const drafts = [...this.entities.values()].filter(({ key }) => !isSubgraph(key));
    const links = this.links.filter(({ from, to }) => !isSubgraph(from) && !isSubgraph(to));
    if (links.length < this.links.length) this.found.add('subgraphRelationships');

    // The writer ends `accDescr` with a sentence on what is drawn, which is no description. Only
    // where it stands is the text known to be the writer's.
    const sentence = describeErDiagram({
      kind: ER_DIAGRAM_KIND,
      version: ER_DIAGRAM_VERSION,
      name: '',
      entities: drafts.map(({ key }) => ({ id: key, name: key, attributes: [] })),
      relationships: links.map(({ from, to, cardinality }) => ({ id: '', from, to, cardinality })),
    });
    const written = this.description === sentence || this.description.endsWith(` ${sentence}`);
    const description = written
      ? this.description.slice(0, -sentence.length).trim()
      : this.description;

    const id = ids();
    const entityIds = new Map<string, string>();
    const entities = drafts.map((draft) => {
      const own = id(draft.key);
      entityIds.set(draft.key, own);
      const comment = written ? draft.comment?.trim() : undefined;
      return {
        id: own,
        name: decode(draft.alias || draft.key) || draft.key,
        ...(comment && { description: comment }),
        attributes: draft.attributes.map((attribute) => this.attribute(attribute, written)),
      };
    });
    const relationships = links.map(({ from, to, label, identifying, cardinality }) => ({
      id: id(`${entityIds.get(from)!}-${entityIds.get(to)!}`),
      from: entityIds.get(from)!,
      to: entityIds.get(to)!,
      ...(label && { label }),
      ...(identifying && { identifying }),
      cardinality,
    }));
    return {
      kind: ER_DIAGRAM_KIND,
      version: ER_DIAGRAM_VERSION,
      name: this.title || fallback || 'Untitled',
      ...(description && { description }),
      ...(this.direction && { direction: this.direction }),
      entities,
      relationships,
    };
  }

  private attribute(draft: DraftAttribute, written: boolean): Attribute {
    const { name, type, used, typeSaid } = realWords(draft);
    if (draft.comment && !used) this.found.add('comments');
    const { keys } = draft;
    return {
      name,
      // The writer has this word for no type; a type of this name has it in the comment too.
      type: written && !typeSaid && type === NO_TYPE ? '' : type,
      ...(keys.has('PK') && { key: true }),
      ...(keys.has('FK') && { foreign: true }),
      ...(keys.has('UK') && { unique: true }),
      ...(draft.optional && { optional: true }),
    };
  }

  private notes(): string[] {
    return (Object.keys(NOTES) as Note[])
      .filter((note) => this.found.has(note))
      .map((note) => NOTES[note]);
  }
}

/** Whether the writer would write `safe` for `real`, which it cannot take as it is. */
const standsFor = (safe: string, real: string): boolean =>
  real !== '' && real !== safe && safe.includes('_') && safeWordKey(safe) === safeWordKey(real);

/**
 * The name and type of an attribute, with those that the writer put into its comment as `name: …`,
 * `type: …` or both. `used` says that the comment is one of the writer, `typeSaid` that it holds
 * the type.
 */
function realWords({ name, type, comment }: DraftAttribute) {
  const isType = (real: string) => standsFor(type, real) || (type === NO_TYPE && real === NO_TYPE);
  if (comment.startsWith('type: ')) {
    const real = comment.slice('type: '.length);
    if (isType(real)) return { name, type: real, used: true, typeSaid: true };
  } else if (comment.startsWith('name: ')) {
    const rest = comment.slice('name: '.length);
    // A name may hold `, type: ` itself; only one of them leaves a name that `name` stands for.
    // What `safeWordKey` keeps is counted piece by piece, so that each character is read once.
    const wanted = safeWordKey(name).length;
    let from = 0;
    let kept = 0;
    for (let at = rest.indexOf(', type: '); at >= 0; at = rest.indexOf(', type: ', at + 1)) {
      kept += safeWordKey(rest.slice(from, at)).length;
      from = at;
      if (kept < wanted) continue;
      const realName = rest.slice(0, at);
      const realType = rest.slice(at + ', type: '.length);
      if (kept === wanted && standsFor(name, realName) && isType(realType)) {
        return { name: realName, type: realType, used: true, typeSaid: true };
      }
      break;
    }
    if (standsFor(name, rest)) return { name: rest, type, used: true, typeSaid: false };
  }
  return { name, type, used: false, typeSaid: false };
}

/**
 * An entity-relationship diagram from the Mermaid text of an `erDiagram`. `name` is the name of the
 * diagram when the text has no title. The notes say what Cartouche has no place for, once per kind of
 * thing.
 *
 * @throws DiagramFormatError with the line and column in `range`
 */
export function readErDiagramMermaid(
  text: string,
  { name = '' }: { readonly name?: string } = {},
): Imported<ErDiagram> {
  return new Reader(text).read(name);
}
