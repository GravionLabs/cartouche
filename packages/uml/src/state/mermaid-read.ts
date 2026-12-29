// A reader of our own for Mermaid's `stateDiagram`; the package `mermaid` is for tests only. It reads
// foreign text: every step goes forward, and all it throws is a `DiagramFormatError` with a
// position. What Cartouche has no place for is left out and named in a note, so that nothing is left
// out silently.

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
  ids,
  MermaidSource,
  mermaidKeyword,
} from '@gravionlabs/cartouche-drawing/mermaid-source';
import { MERMAID_FILE_PATTERNS } from '../class/mermaid-read';
import {
  STATE_DIAGRAM_KIND,
  STATE_DIAGRAM_VERSION,
  type State,
  type StateDiagram,
  type Transition,
} from './model';
import type { PseudostateType } from './pseudostates';
import { parseTransitionLine } from './transition-line';

/** Mermaid state diagrams as an importer of the kind. It reads the first of the files it gets. */
export const stateDiagramMermaidImporter: Importer<StateDiagram> = {
  id: 'mermaid',
  label: 'Mermaid',
  filePatterns: MERMAID_FILE_PATTERNS,
  accepts: ([file]) => /^stateDiagram(-v2)?$/.test(mermaidKeyword(file?.content ?? '')),
  import([file]) {
    if (!file) throw new DiagramFormatError('There is no file to read.');
    return readStateDiagramMermaid(file.content, {
      name: file.name.replace(/\.[^.]*$/, ''),
    });
  },
};

const DIRECTIONS: Record<string, Direction> = {
  TB: 'top-bottom',
  BT: 'bottom-top',
  LR: 'left-right',
  RL: 'right-left',
};

/** The drawing and the exporters go into states in states one call per level. */
const MAX_NESTING = 100;

/** A longer id of a state is not repeated in those of its initial and final state. */
const MAX_PARENT_IN_ID = 100;

/** What is left out, in the order the notes are given. */
const NOTES = {
  regions: 'Concurrent regions are left out; their states lie together in their state.',
  notes: 'Notes are left out.',
  styles: 'Styles are left out.',
  links: 'Links and callbacks are left out.',
  directions: 'Directions within a state are left out.',
  settings: 'Directives and settings of Mermaid are left out.',
} as const;
type Note = keyof typeof NOTES;

const UNKNOWN = 'This is no statement of a state diagram';
const BAD_PSEUDOSTATE = 'A choice, fork or join is written as "state name <<fork>>"';
const BLOCK_OF_PSEUDOSTATE = 'A choice, fork or join has no block';
const BAD_NOTE = 'A note is written as "note left of", "note right of" or note "…" as a name';

// All patterns are sticky or anchored and cannot backtrack far.
/**
 * The word of a statement, which Mermaid reads in any case. `direction` before `-->` or `:` and
 * `hide` without `empty description` after it are names of states.
 */
const KEYWORD =
  /(state|note|direction(?![ \t\u00a0]*(?:-->|:))|classDef|class|style|linkStyle(?![ \t\u00a0]*(?:-->|:))|click|scale|hide(?=[ \t\u00a0]+empty[ \t\u00a0]+description))(?=[ \t\u00a0"]|$)/iy;
/** The name of a state in a transition; `-`, `:` and `%%` end it, as in Mermaid. */
const ID = /(?:(?!%%)[^\s:\-{}<>;"[\]])+/y;
/**
 * The name of a state after `state`, where Mermaid allows `-`. `%%` ends it too, but not right
 * before the `{` of a state without `as`.
 */
const DECLARED_ID = /[^\s:{}<>;"[\]]+/y;
/**
 * What makes a `state` statement a choice, fork or join. Mermaid looks for each in the whole rest of
 * the line, also in a comment, in quotes and after a `{`, in this order.
 */
const PSEUDOSTATES: Readonly<Record<string, PseudostateType>> = {
  '<<fork>>': 'fork',
  '<<join>>': 'join',
  '<<choice>>': 'choice',
  '[[fork]]': 'fork',
  '[[join]]': 'join',
  '[[choice]]': 'choice',
};
const PSEUDOSTATE = /<<(?:fork|join|choice)>>|\[\[(?:fork|join|choice)\]\]/gi;
const WORD = /[A-Za-z]+/y;
const QUOTED = /"([^"]*)"/y;
const REGIONS = /--(?!>)/y;
const AS = /as(?=[ \t\u00a0])/iy;
const SIDE_OF = /(left|right)[ \t]+of(?=[ \t\u00a0])/iy;
/** The state of a note, as Mermaid ends it. */
const NOTED = /[^\s:]+/y;
// What follows the word of a statement that is left out; anything else is no such statement.
const CLASS_DEF = /\w+[ \t\u00a0]+(?=\S)/y;
const CLASSES = /\w+(?:[ \t]*,[ \t]*\w+)*[ \t\u00a0]+(?=\S)/y;
const STYLE = /[\w,]+[ \t\u00a0]+(?=\S)/y;
const LINK_STYLE = /(?=\S)/y;
const CLICK = /[^\s"]+[ \t]+(?:href[ \t]+)?"[^"]*"(?:[ \t]+"[^"]*")?/iy;
const SCALE = /\d+[ \t]+width(?![\p{L}\p{M}\p{N}_])/iuy;
const EMPTY_DESCRIPTION = /empty[ \t\u00a0]+description/iy;
const END_NOTE = /^end[ \t]+note(?![\p{L}\p{M}\p{N}_])/iu;
const ACC_TITLE = /accTitle\s*:/iy;
const ACC_DESCR = /accDescr\s*:/iy;
const ACC_DESCR_BLOCK = /accDescr\s*\{/iy;
/** `entry / …`, as the writer and the SVG show what is done in a state. */
const ACTIVITY = /^(entry|do|exit)\s*\/(.*)$/s;

/** A text in which `\n` and `<br>` break the line, as Mermaid draws it. */
const broken = (raw: string): string => raw.replace(/\\n|<br\s?\/?>/gi, '\n').trim();

/** One text of a state: what stands after `as`, after a colon, or in a note. */
interface StateText {
  readonly from: 'as' | 'colon' | 'note';
  readonly raw: string;
}

interface Draft {
  readonly key: string;
  /** `state` for a state; a choice, fork or join once a mark says so. */
  type: State['type'];
  readonly texts: StateText[];
  parent?: Draft;
  /** How sure the parent is: a block of its own, a `state` statement, a mere mention. */
  rank: number;
  /** How many states it lies in, itself counted, once it has a block. */
  depth: number;
}

interface Link {
  readonly from: Draft;
  readonly to: Draft;
  readonly label: string;
}

class Reader extends MermaidSource {
  /** The states by their names in the text, in the order of their first mention. */
  private readonly states = new Map<string, Draft>();
  /** The initial and final states, by the state they lie in. */
  private readonly starts = new Map<Draft | undefined, Draft>();
  private readonly ends = new Map<Draft | undefined, Draft>();
  private readonly drafts: Draft[] = [];
  private readonly links: Link[] = [];
  /** The states whose blocks are open. */
  private readonly open: Draft[] = [];
  /** The state whose `}` was the last statement, which alone may get a note. */
  private closed?: Draft;
  private readonly noted = new Set<Draft>();
  /** Where each mark of a pseudostate stands last in a line; a search for each would add up. */
  private marked?: {
    readonly text: string;
    readonly last: ReadonlyMap<string, number>;
  };
  private readonly found = new Set<Note>();
  private direction?: Direction;
  private description = '';

  protected settings(): void {
    this.found.add('settings');
  }

  /** Mermaid also takes `#` as the start of a comment. A comment goes to the end of its line. */
  protected override end(cursor: Cursor): void {
    if (cursor.done()) return;
    if (!cursor.take('%%') && !cursor.take('#')) cursor.fail('Unexpected text');
    cursor.at = cursor.text.length;
  }

  /** The end of a statement, which the `}` of its block may follow on the same line. */
  private statementEnd(cursor: Cursor): void {
    if (cursor.done() || (this.open.length > 0 && cursor.text[cursor.at] === '}')) return;
    this.end(cursor);
  }

  read(fallback: string): Imported<StateDiagram> {
    this.header();
    for (let cursor = this.line(); cursor; cursor = this.line()) {
      // `{` and `}` may be followed by the next statement on the same line.
      while (!cursor.done() && !cursor.take('%%') && !cursor.take('#')) this.statement(cursor);
    }
    if (this.open.length > 0) this.failAtEnd('The "}" of a state is missing');
    return { model: this.model(fallback), notes: this.notes() };
  }

  private header(): void {
    let cursor = this.line();
    if (cursor && cursor.text.trim() === '---') {
      this.frontmatter(cursor);
      cursor = this.line();
    }
    while (cursor?.take('#')) cursor = this.line();
    if (!cursor) this.failAtEnd('There is no "stateDiagram-v2"');
    const start = cursor.at;
    if (!cursor.keyword('stateDiagram-v2') && !cursor.keyword('stateDiagram')) {
      cursor.fail('A "stateDiagram" or "stateDiagram-v2" is expected here', start);
    }
    this.end(cursor);
  }

  private statement(cursor: Cursor): void {
    const start = cursor.at;
    const closed = this.closed;
    this.closed = undefined;
    if (cursor.take('}')) {
      const state = this.open.pop();
      if (!state) cursor.fail('There is nothing for this "}" to close', start);
      this.closed = state;
    } else if (cursor.match(REGIONS)) {
      // Mermaid reads `--` only within a state.
      if (this.open.length === 0) cursor.fail(UNKNOWN, start);
      this.found.add('regions');
    } else if (cursor.match(ACC_TITLE)) {
      this.title = clean(cursor.rest());
    } else if (cursor.match(ACC_DESCR)) {
      this.description = clean(cursor.rest());
    } else if (cursor.match(ACC_DESCR_BLOCK)) {
      this.description = this.block(cursor);
    } else {
      cursor.at = start;
      const keyword = cursor.match(KEYWORD)?.[1]?.toLowerCase();
      cursor.space();
      if (keyword === undefined) this.relationOrText(cursor);
      else if (keyword === 'state') this.declaration(cursor);
      else if (keyword === 'note') this.note(cursor, closed, start);
      else if (keyword === 'direction') this.directionStatement(cursor, start);
      else this.leftOut(cursor, keyword, start);
    }
  }

  /** Styles, links and settings. */
  private leftOut(cursor: Cursor, keyword: string, start: number): void {
    const [note, shape] = (
      {
        classdef: ['styles', CLASS_DEF],
        class: ['styles', CLASSES],
        style: ['styles', STYLE],
        linkstyle: ['styles', LINK_STYLE],
        click: ['links', CLICK],
        scale: ['settings', SCALE],
        hide: ['settings', EMPTY_DESCRIPTION],
      } as const
    )[keyword as 'classdef' | 'class' | 'style' | 'linkstyle' | 'click' | 'scale' | 'hide'];
    if (!cursor.match(shape)) cursor.fail(UNKNOWN, start);
    this.found.add(note);
    // Mermaid takes a style up to the end of the line.
    if (note === 'styles') cursor.rest();
    else this.statementEnd(cursor);
  }

  /** `:::name` after the name of a state, which gives it a class. */
  private styleClass(cursor: Cursor): void {
    const at = cursor.at;
    if (!cursor.take(':::')) return;
    cursor.space();
    if (!cursor.match(ID)) cursor.fail('The name of a class is expected', at);
    this.found.add('styles');
    cursor.space();
  }

  private directionStatement(cursor: Cursor, start: number): void {
    const word = (cursor.match(WORD)?.[0] ?? '').toUpperCase();
    if (!Object.hasOwn(DIRECTIONS, word)) cursor.fail('A direction is TB, BT, LR or RL', start);
    if (this.open.length > 0) this.found.add('directions');
    else this.direction = DIRECTIONS[word];
    this.statementEnd(cursor);
  }

  /** The mark of a pseudostate that makes the rest of the line up to it the name of one. */
  private mark(cursor: Cursor):
    | {
        readonly from: number;
        readonly to: number;
        readonly type: PseudostateType;
      }
    | undefined {
    if (this.marked?.text !== cursor.text) {
      const last = new Map<string, number>();
      for (const found of cursor.text.matchAll(PSEUDOSTATE)) {
        last.set(found[0].toLowerCase(), found.index);
      }
      this.marked = { text: cursor.text, last };
    }
    for (const mark of Object.keys(PSEUDOSTATES)) {
      const from = this.marked.last.get(mark);
      if (from !== undefined && from >= cursor.at) {
        return { from, to: from + mark.length, type: PSEUDOSTATES[mark]! };
      }
    }
    return undefined;
  }

  /** What follows `state`. */
  private declaration(cursor: Cursor): void {
    const mark = this.mark(cursor);
    if (mark) {
      const key = cursor.text.slice(cursor.at, mark.from).trim();
      // As for a state, `%%` ends the name.
      const comment = key.indexOf('%%');
      const name = (comment < 0 ? key : key.slice(0, comment)).trim();
      if (name) {
        const state = this.state(name);
        if (state.rank === 2) cursor.fail(BLOCK_OF_PSEUDOSTATE, mark.from);
        state.type = mark.type;
        this.place(state, 1);
      }
      // Mermaid reads what follows as the next statement.
      cursor.at = mark.to;
      return;
    }
    let name: string | undefined;
    if (cursor.text[cursor.at] === '"') {
      const quoted = cursor.match(QUOTED);
      if (!quoted) cursor.fail('The closing quote is missing');
      name = quoted[1]!;
      cursor.space();
      if (!cursor.match(AS)) cursor.fail('An "as" and the name of the state are expected');
      cursor.space();
    }
    const from = cursor.at;
    let key = cursor.match(DECLARED_ID)?.[0] ?? '';
    cursor.space();
    const comment = key.indexOf('%%');
    if (comment >= 0 && (name !== undefined || cursor.text[cursor.at] !== '{')) {
      key = key.slice(0, comment);
      cursor.at = from + comment;
    }
    if (!key) cursor.fail('The name of a state is expected', from);
    const state = this.state(key);
    if (name !== undefined) state.texts.push({ from: 'as', raw: name });
    cursor.space();
    const at = cursor.at;
    if (cursor.take('<<') || cursor.take('[[')) cursor.fail(BAD_PSEUDOSTATE, at);
    this.styleClass(cursor);
    // Mermaid reads `as s1:text` as the name and a line of the state.
    if (name !== undefined && cursor.take(':')) {
      const colon = cursor.text.indexOf('{', cursor.at);
      const end = colon < 0 ? cursor.text.length : colon;
      state.texts.push({
        from: 'colon',
        raw: cursor.text.slice(cursor.at, end).trim(),
      });
      cursor.at = end;
    }
    if (cursor.take('{')) this.enter(state, cursor, at);
    else {
      this.place(state, 1);
      this.statementEnd(cursor);
    }
  }

  /** The block of a state opens. */
  private enter(state: Draft, cursor: Cursor, at: number): void {
    if (state.type !== 'state') cursor.fail(BLOCK_OF_PSEUDOSTATE, at);
    // Only the first block says where the state lies, so no circle can come of it.
    if (state.rank < 2) {
      state.parent = this.open.at(-1);
      state.rank = 2;
      state.depth = (state.parent?.depth ?? 0) + 1;
      if (state.depth > MAX_NESTING) cursor.fail('States are nested too deeply', at);
    }
    if (this.open.length >= MAX_NESTING) cursor.fail('States are nested too deeply', at);
    this.open.push(state);
  }

  private state(key: string): Draft {
    let state = this.states.get(key);
    if (!state) {
      state = { key, type: 'state', texts: [], rank: -1, depth: 0 };
      this.states.set(key, state);
      this.drafts.push(state);
    }
    return state;
  }

  /** The state lies in the open block, unless something surer says otherwise. */
  private place(state: Draft, rank: 0 | 1): void {
    const parent = this.open.at(-1);
    // A mention outside of all blocks says nothing.
    if (rank <= state.rank || (rank === 0 && !parent) || parent === state) return;
    state.parent = parent;
    state.rank = rank;
  }

  /** The state at one end of a transition; `[*]` is the initial or final one of the open block. */
  private endpoint(cursor: Cursor, side: 'from' | 'to'): Draft {
    const at = cursor.at;
    if (cursor.take('[*]')) {
      const parent = this.open.at(-1);
      const known = side === 'from' ? this.starts : this.ends;
      let pseudostate = known.get(parent);
      if (!pseudostate) {
        const type = side === 'from' ? 'initial' : 'final';
        pseudostate = { key: '', type, texts: [], parent, rank: 2, depth: 0 };
        known.set(parent, pseudostate);
        this.drafts.push(pseudostate);
      }
      return pseudostate;
    }
    const key = cursor.match(ID)?.[0];
    if (key === undefined) cursor.fail(UNKNOWN, at);
    const state = this.state(key);
    this.place(state, 0);
    return state;
  }

  /** `a --> b : text`, `a : text` or only `a`. */
  private relationOrText(cursor: Cursor): void {
    const start = cursor.at;
    const pseudostate = cursor.text.startsWith('[*]', start);
    const key = pseudostate ? '[*]' : cursor.match(ID)?.[0];
    if (key === undefined) cursor.fail(UNKNOWN, start);
    cursor.at = start + key.length;
    cursor.space();
    const at = cursor.at;
    if (cursor.take('<<') || cursor.take('[[')) cursor.fail(BAD_PSEUDOSTATE, at);
    this.styleClass(cursor);
    const arrow = cursor.at;
    if (cursor.take('-->')) {
      cursor.at = start;
      const from = this.endpoint(cursor, 'from');
      cursor.at = arrow + '-->'.length;
      cursor.space();
      const to = this.endpoint(cursor, 'to');
      cursor.space();
      this.styleClass(cursor);
      let label = '';
      if (cursor.take(':')) label = cursor.rest();
      else this.statementEnd(cursor);
      this.links.push({ from, to, label });
      return;
    }
    if (pseudostate) cursor.fail('A "-->" is expected', arrow);
    const state = this.state(key);
    this.place(state, 0);
    if (cursor.take(':')) {
      const raw = cursor.rest();
      if (!raw) cursor.fail('A description is expected', at);
      state.texts.push({ from: 'colon', raw });
    } else this.statementEnd(cursor);
  }

  /**
   * `note right of s` with lines up to `end note`, right after the block of `s`, is how the writer
   * puts what a state with others inside is described with. Every other note is left out.
   */
  private note(cursor: Cursor, closed: Draft | undefined, start: number): void {
    if (cursor.text[cursor.at] === '"') {
      this.floatingNote(cursor);
      return;
    }
    const side = cursor.match(SIDE_OF)?.[1]?.toLowerCase();
    if (!side) cursor.fail(BAD_NOTE, start);
    cursor.space();
    const key = cursor.match(NOTED)?.[0];
    if (key === undefined) cursor.fail('The name of a state is expected');
    let target: Draft | undefined;
    if (side === 'right' && closed?.key === key && !this.noted.has(closed) && cursor.done()) {
      target = closed;
      this.noted.add(closed);
    } else {
      this.found.add('notes');
      // As Mermaid, which shows a state that only a note mentions.
      ID.lastIndex = 0;
      if (ID.exec(key)?.[0] === key) this.place(this.state(key), 0);
      cursor.space();
      if (cursor.take(':')) {
        cursor.rest();
        return;
      }
    }
    while (this.next < this.lines.length) {
      const line = this.load();
      const raw = line.text.slice(line.at).trim();
      const end = END_NOTE.exec(raw);
      if (end) {
        line.at += end[0].length;
        this.end(line);
        cursor.at = cursor.text.length;
        return;
      }
      if (raw) target?.texts.push({ from: 'note', raw });
    }
    this.failAtEnd('The "end note" is missing');
  }

  /** `note "text" as name`, whose text may run over several lines. */
  private floatingNote(cursor: Cursor): void {
    const at = cursor.at;
    let line = cursor;
    let close = line.text.indexOf('"', at + 1);
    while (close < 0) {
      if (this.next >= this.lines.length) cursor.fail('The closing quote is missing', at);
      line = this.load();
      close = line.text.indexOf('"');
    }
    line.at = close + 1;
    line.space();
    if (!line.match(AS)) line.fail('An "as" and the name of the note are expected');
    line.space();
    if (!line.match(NOTED)) line.fail('The name of the note is expected');
    this.found.add('notes');
    if (line === cursor) this.statementEnd(cursor);
    else {
      this.end(line);
      cursor.at = cursor.text.length;
    }
  }

  private model(fallback: string): StateDiagram {
    const id = ids();
    const connected = new Set(this.links.flatMap(({ from, to }) => [from, to]));
    // An initial or final state is only there for its transitions.
    const drafts = this.drafts.filter(
      (draft) => (draft.type !== 'initial' && draft.type !== 'final') || connected.has(draft),
    );
    const stateIds = new Map<Draft, string>();
    // The states keep their names of the text; the initial and final states take what is left.
    for (const draft of drafts) {
      if (draft.type !== 'initial' && draft.type !== 'final') stateIds.set(draft, id(draft.key));
    }
    for (const draft of drafts) {
      if (draft.type !== 'initial' && draft.type !== 'final') continue;
      const word = draft.type === 'initial' ? 'start' : 'end';
      const parent = draft.parent && stateIds.get(draft.parent)!;
      const short = parent !== undefined && parent.length <= MAX_PARENT_IN_ID;
      stateIds.set(draft, id(short ? `${parent}-${word}` : word));
    }
    const states = drafts.map((draft): State => {
      const own = stateIds.get(draft)!;
      const parent = draft.parent && { parent: stateIds.get(draft.parent)! };
      if (draft.type === 'initial' || draft.type === 'final') {
        return { id: own, type: draft.type, ...parent };
      }
      return { id: own, type: draft.type, ...texts(draft), ...parent };
    });
    const transitions = this.links.map(({ from, to, label }): Transition => {
      const ends = { from: stateIds.get(from)!, to: stateIds.get(to)! };
      return { id: id(`${ends.from}-${ends.to}`), ...ends, ...events(label) };
    });
    const diagram: StateDiagram = {
      kind: STATE_DIAGRAM_KIND,
      version: STATE_DIAGRAM_VERSION,
      name: this.title || fallback || 'Untitled',
      ...(this.direction && { direction: this.direction }),
      states,
      transitions,
    };
    const description = this.ownDescription(drafts);
    if (!description) return diagram;
    const { kind, version, name, ...rest } = diagram;
    return { kind, version, name, description, ...rest };
  }

  /**
   * `accDescr` without the sentences on what is drawn, which the writer ends it with. They count
   * what Mermaid cannot show too, so they are known by their shape and the number of states,
   * choices, forks and joins, the transitions left open; and only in a text that names its states
   * as the writer does.
   */
  private ownDescription(drafts: readonly Draft[]): string {
    const all = [...this.states.values()];
    const written = all.every(
      ({ key, type, texts }) =>
        /^s\d+$/.test(key) && (type !== 'state' || texts.some(({ from }) => from === 'as')),
    );
    if (!written) return this.description;
    // As in `describeStateDiagram`: the kinds that are there, in this order, then the transitions.
    const kinds: readonly [State['type'], string, string][] = [
      ['state', 'state', 'states'],
      ['choice', 'choice', 'choices'],
      ['fork', 'fork', 'forks'],
      ['join', 'join', 'joins'],
    ];
    const items = kinds.flatMap(([type, one, many]) => {
      const n = drafts.filter((draft) => draft.type === type).length;
      return n === 0 ? [] : [`${n} ${n === 1 ? one : many}`];
    });
    const transitions = '\\d+ transitions?';
    const listed = (parts: readonly string[]) =>
      parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
    const heads =
      items.length === 0
        ? [transitions, 'An empty state diagram']
        : [listed([...items, transitions]), listed(items)];
    const found = [
      ...this.description.matchAll(new RegExp(`(?<=^| )(?:${heads.join('|')})\\.(?= In |$)`, 'g')),
    ].at(-1);
    return found ? this.description.slice(0, found.index).trim() : this.description;
  }

  private notes(): string[] {
    return (Object.keys(NOTES) as Note[])
      .filter((note) => this.found.has(note))
      .map((note) => NOTES[note]);
  }
}

/**
 * The name, description and activities of a state. As Mermaid shows it, the first text that is no
 * activity is the name, and without one the name of the text is.
 */
function texts({ key, type, texts }: Draft): Partial<State> {
  let name: string | undefined;
  const description: string[] = [];
  const activities: Record<'entry' | 'do' | 'exit', string[]> = {
    entry: [],
    do: [],
    exit: [],
  };
  for (const { from, raw } of texts) {
    const line = broken(raw);
    const activity = from === 'as' ? null : ACTIVITY.exec(line);
    if (activity) {
      const value = clean(activity[2]!);
      if (value) activities[activity[1] as keyof typeof activities].push(value);
      continue;
    }
    const value = decode(line);
    if (!value) continue;
    if (name === undefined && from !== 'note') name = value;
    // The same `state "…" as` again adds nothing.
    else if (from !== 'as' || value !== name) description.push(value);
  }
  const joined = (values: readonly string[]) => values.join('\n');
  return {
    // A state without a text is named by its key; a choice, fork or join without one has no name.
    ...((name !== undefined || type === 'state') && { name: name ?? key }),
    ...(description.length > 0 && { description: joined(description) }),
    ...(activities.entry.length > 0 && { entry: joined(activities.entry) }),
    ...(activities.do.length > 0 && { do: joined(activities.do) }),
    ...(activities.exit.length > 0 && { exit: joined(activities.exit) }),
  };
}

/**
 * Trigger, guard and action of the text of a transition. A text that is not written that way, such
 * as `a [b] c`, is the trigger as a whole.
 */
function events(label: string): Pick<Transition, 'trigger' | 'guard' | 'action'> {
  const line = broken(label);
  const parsed = parseTransitionLine(line);
  const parts = 'parts' in parsed ? parsed.parts : { trigger: line };
  return Object.fromEntries(
    Object.entries(parts)
      .map(([key, value]) => [key, clean(value ?? '')])
      .filter(([, value]) => value),
  );
}

/**
 * A state diagram from the Mermaid text of a `stateDiagram` or `stateDiagram-v2`. `name` is the
 * name of the diagram when the text has no title. The notes say what Cartouche has no place for,
 * once per kind of thing.
 *
 * @throws DiagramFormatError with the line and column in `range`
 */
export function readStateDiagramMermaid(
  text: string,
  { name = '' }: { readonly name?: string } = {},
): Imported<StateDiagram> {
  return new Reader(text).read(name);
}
