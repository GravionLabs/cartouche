// A reader of our own for Mermaid's `sequenceDiagram`; the package `mermaid` is for tests only. It
// reads foreign text: every step goes forward, so that the time grows linearly with the input, and
// all it throws is a `DiagramFormatError` with a position.

import {
  DiagramFormatError,
  type Imported,
  type Importer,
  YAML_LIMITS,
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
import { describeSequenceDiagram } from './describe';
import { type MermaidBox, readMermaidBox } from './mermaid-box';
import {
  type Branch,
  type FragmentKind,
  type Message,
  type MessageKind,
  type Note,
  type ParticipantGroup,
  PARTICIPANT_KINDS,
  type ParticipantKind,
  SEQUENCE_DIAGRAM_KIND,
  SEQUENCE_DIAGRAM_VERSION,
  type SequenceDiagram,
  type SequenceItem,
} from './model';

/** Mermaid sequence diagrams as an importer of the kind. It reads the first of the files it gets. */
export const sequenceDiagramMermaidImporter: Importer<SequenceDiagram> = {
  id: 'mermaid',
  label: 'Mermaid',
  filePatterns: MERMAID_FILE_PATTERNS,
  accepts: ([file]) => /^sequenceDiagram$/i.test(mermaidKeyword(file?.content ?? '')),
  import([file]) {
    if (!file) throw new DiagramFormatError('There is no file to read.');
    return readSequenceDiagramMermaid(file.content, {
      name: file.name.replace(/\.[^.]*$/, ''),
    });
  },
};

/** What is left out or read as something else, in the order the notes are given. */
const NOTES = {
  boxes: 'Boxes without participants are left out.',
  unnamed: 'Boxes without a name are called "Group".',
  colors: 'Colors of boxes that are not a name or rgb are left out.',
  rects: 'Coloured backgrounds (rect) are left out.',
  links: 'Links and other details of participants are left out.',
  autonumber: 'All messages are numbered from 1; a start, step or stop of autonumber is left out.',
  settings: 'Settings of Mermaid are left out.',
  sides: 'Notes left or right of a participant are read as notes on it.',
  kinds: 'Collections and queues are read as participants.',
  noHead: 'Lines without an arrowhead are drawn with one.',
  crosses: 'Crosses of lost messages are drawn as arrowheads.',
  twoWay: 'Arrows with two ends keep only one of them.',
  halves: 'Half arrowheads are drawn as whole ones.',
  central: 'Central connections of arrows are left out.',
  activations: 'Activations that no message to their participant starts are left out.',
  deactivations: 'An activation ends after the next reply of its participant; other ends are lost.',
  creations: 'A create or destroy without a message to its participant is left out.',
} as const;
type Left = keyof typeof NOTES;

type Kind = 'fragment' | 'box' | 'rect';

interface Draft {
  name: string;
  kind: ParticipantKind;
}

type DraftMessage = { -readonly [K in keyof Message]: Message[K] };

interface DraftBranch {
  readonly label: string;
  readonly messages: DraftItem[];
}

interface DraftFragment {
  readonly fragment: FragmentKind;
  readonly label: string;
  readonly messages: DraftItem[];
  readonly else: DraftBranch[];
}

type DraftItem = DraftMessage | DraftFragment;

interface DraftBox extends Omit<MermaidBox, 'lost'> {
  /** The names messages use, in the order they are in the box. */
  readonly members: string[];
}

interface Open {
  readonly type: Kind;
  /** Only of a fragment. */
  readonly draft?: DraftFragment;
  /** Only of a box. */
  readonly box?: DraftBox;
  /** Where messages go, and how many collections of the file are around that list, itself counted. */
  readonly list: DraftItem[];
  readonly depth: number;
  /** The depth of the list the block stands in. */
  readonly outer: number;
}

/** The word that starts a further branch of a fragment. */
const BRANCHES: Readonly<Record<string, FragmentKind>> = {
  else: 'alt',
  and: 'par',
  option: 'critical',
};
const FRAGMENTS: Readonly<Record<string, FragmentKind>> = {
  alt: 'alt',
  opt: 'opt',
  loop: 'loop',
  par: 'par',
  par_over: 'par',
  break: 'break',
  critical: 'critical',
};

// All patterns are sticky or anchored and cannot backtrack far.
const HEADER = /sequenceDiagram(?![\w-])/iy;
const WORD = /[A-Za-z_]+(?![A-Za-z0-9_])/y;
const ACC_TITLE = /accTitle\s*:/iy;
const ACC_DESCR = /accDescr\s*:/iy;
const ACC_DESCR_BLOCK = /accDescr\s*\{/iy;
const ENTITY = /#\w+;/y;
const SIDE = /(left\s+of|right\s+of|over)(?![\w])/iy;
/** The arrows of messages. One that begins with another one comes before it. */
const ARROWS = [
  '<<-->>',
  '<<->>',
  '-->>',
  '->>',
  // Half arrowheads, at the end and at the start.
  '--|\\',
  '--|/',
  '--\\\\',
  '--//',
  '/|--',
  '\\|--',
  '//--',
  '\\\\--',
  '-|\\',
  '-|/',
  '-\\\\',
  '-//',
  '/|-',
  '\\|-',
  '//-',
  '\\\\-',
  '-->',
  '->',
  '--x',
  '-x',
  '--)',
  '-)',
];

/** A text in which `<br>` breaks the line, as Mermaid draws it. */
const multiline = (raw: string): string => decode(raw.replace(/<br\s?\/?>/gi, '\n').trim());

/** The text of a message, note or block, which may begin with `wrap:` or `nowrap:`. */
const say = (raw: string): string => multiline(raw.trim().replace(/^(?:no)?wrap:/i, ''));

class Reader extends MermaidSource {
  private readonly participants = new Map<string, Draft>();
  private readonly boxes: DraftBox[] = [];
  /** The box each participant is in, by the name messages use. */
  private readonly boxed = new Map<string, DraftBox>();
  private readonly messages: DraftItem[] = [];
  private readonly open: Open[] = [];
  private readonly noted: { on: string[]; after: DraftMessage | undefined; text: string }[] = [];
  private readonly found = new Set<Left>();
  private readonly creating = new Set<string>();
  private readonly destroying = new Set<string>();
  /** Participants deactivated where no reply of theirs ends the activation. */
  private readonly deactivated = new Set<string>();
  /** The last message of all, which a note follows. */
  private previous: DraftMessage | undefined;
  /** The same as long as no block began or ended since: what `activate` belongs to. */
  private activatable: DraftMessage | undefined;
  private description = '';
  private numbered = false;

  protected settings(): void {
    this.found.add('settings');
  }

  read(fallback: string): Imported<SequenceDiagram> {
    this.header();
    for (let line = this.line(); line; line = this.line()) this.statements(line);
    if (this.open.length > 0) this.failAtEnd('The "end" of a block is missing');
    if (this.creating.size > 0 || this.destroying.size > 0) this.found.add('creations');
    return { model: this.model(fallback), notes: this.notes() };
  }

  private header(): void {
    let cursor = this.line();
    if (cursor && cursor.text.trim() === '---') {
      this.frontmatter(cursor);
      cursor = this.line();
    }
    while (cursor?.text.startsWith('#', cursor.at)) cursor = this.line();
    if (!cursor) this.failAtEnd('There is no "sequenceDiagram"');
    if (!cursor.match(HEADER)) cursor.fail('"sequenceDiagram" is expected here');
    this.statements(cursor);
  }

  /** The statements of one line, which `;` separates; `#` starts a comment. */
  private statements(line: Cursor): void {
    while (
      !line.done() &&
      !line.text.startsWith('%%', line.at) &&
      !line.text.startsWith('#', line.at)
    ) {
      // These take the rest of the line, whatever is in it.
      if (line.match(ACC_TITLE)) {
        this.title = clean(line.rest());
      } else if (line.match(ACC_DESCR)) {
        this.description = clean(line.rest());
      } else if (line.match(ACC_DESCR_BLOCK)) {
        this.description = this.block(line);
      } else if (!line.take(';')) {
        const end = statementEnd(line.text, line.at);
        const statement = new Cursor(line.text.slice(0, end), line.line);
        statement.at = line.at;
        this.statement(statement);
        if (line.text[end] !== ';') return;
        line.at = end + 1;
      }
    }
  }

  private statement(cursor: Cursor): void {
    const start = cursor.at;
    const word = cursor.match(WORD)?.[0].toLowerCase() ?? '';
    const spaced = /\s/.test(cursor.text[cursor.at] ?? '');
    cursor.space();
    const fragment = own(FRAGMENTS, word);
    if (fragment) {
      this.begin(fragment, say(cursor.rest()), cursor, start);
    } else if (own(BRANCHES, word)) {
      this.branch(word, say(cursor.rest()), cursor, start);
    } else if (word === 'end') {
      if (!this.open.pop()) cursor.fail('There is nothing for this "end" to close', start);
      this.activatable = undefined;
      this.end(cursor);
    } else if (word === 'box' || word === 'rect') {
      const { list, depth } = this.current();
      const box = word === 'box' ? this.box(cursor.rest()) : undefined;
      if (!box) this.found.add('rects');
      this.open.push({ type: word, ...(box && { box }), list, depth, outer: depth });
    } else if (word === 'participant' || word === 'actor') {
      this.declaration(word, cursor);
    } else if (word === 'create') {
      const at = cursor.at;
      const kind = cursor.match(WORD)?.[0].toLowerCase();
      if (kind !== 'participant' && kind !== 'actor') {
        cursor.fail('"participant" or "actor" is expected', at);
      }
      cursor.space();
      this.creating.add(this.declaration(kind, cursor));
    } else if (word === 'destroy') {
      const key = this.name(cursor.rest(), cursor, start);
      this.declare(key);
      this.destroying.add(key);
      this.deactivated.delete(key);
    } else if (word === 'activate') {
      this.activate(this.name(cursor.rest(), cursor, start));
    } else if (word === 'deactivate') {
      this.deactivate(this.name(cursor.rest(), cursor, start));
    } else if (word === 'note') {
      this.note(cursor);
    } else if (word === 'autonumber') {
      this.autonumber(cursor.rest());
    } else if (spaced && ['link', 'links', 'properties', 'details'].includes(word)) {
      this.found.add('links');
    } else if (spaced && word === 'title') {
      this.title = clean(cursor.rest().replace(/^:/, ''));
    } else if (word === 'title' && cursor.take(':')) {
      this.title = clean(cursor.rest());
    } else {
      cursor.at = start;
      this.message(cursor);
    }
  }

  /** `autonumber`, `autonumber <start> <step>` or `autonumber off`. */
  private autonumber(rest: string): void {
    const args = rest.replace(/%%.*/, '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (args[0] === 'off') {
      if (this.numbered) this.found.add('autonumber');
      return;
    }
    // Numbering that begins partway, or with another start or step, is not that of the diagram.
    if (this.previous || args.some((arg) => Number(arg) !== 1)) this.found.add('autonumber');
    this.numbered = true;
  }

  private current(): { list: DraftItem[]; depth: number } {
    // The document and its list of messages are around the outermost messages.
    return this.open.at(-1) ?? { list: this.messages, depth: 2 };
  }

  /** The file of a diagram may only be so deep, so deeper blocks could not be opened again. */
  private fit(depth: number, cursor: Cursor, at: number): void {
    if (depth > YAML_LIMITS.maxDepth) cursor.fail('Blocks are nested too deeply', at);
  }

  private begin(fragment: FragmentKind, label: string, cursor: Cursor, at: number): void {
    const { list, depth } = this.current();
    // The fragment and its list of messages.
    this.fit(depth + 2, cursor, at);
    const draft: DraftFragment = { fragment, label, messages: [], else: [] };
    list.push(draft);
    this.open.push({
      type: 'fragment',
      draft,
      list: draft.messages,
      depth: depth + 2,
      outer: depth,
    });
    this.activatable = undefined;
  }

  private branch(word: string, label: string, cursor: Cursor, at: number): void {
    const block = this.open.at(-1);
    const fragment = BRANCHES[word]!;
    if (block?.draft?.fragment !== fragment) {
      cursor.fail(`"${word}" belongs in "${fragment}"`, at);
    }
    // The fragment, its list of branches, the branch and its list of messages.
    const depth = block.outer + 4;
    this.fit(depth, cursor, at);
    const branch: DraftBranch = { label, messages: [] };
    block.draft.else.push(branch);
    this.open[this.open.length - 1] = { ...block, list: branch.messages, depth };
    this.activatable = undefined;
  }

  /** A name as messages and statements use it. */
  private name(raw: string, cursor: Cursor, at: number): string {
    const name = raw.trim();
    if (!name || /[<>:,;]/.test(name)) cursor.fail('A name of a participant is expected', at);
    return name;
  }

  private declare(key: string): Draft {
    let draft = this.participants.get(key);
    if (!draft) {
      draft = { name: multiline(key) || key, kind: 'participant' };
      this.participants.set(key, draft);
    }
    return draft;
  }

  /** What follows `box`. */
  private box(rest: string): DraftBox {
    const { name, color, lost } = readMermaidBox(rest);
    if (lost) this.found.add('colors');
    const box: DraftBox = { name: say(name), ...(color && { color }), members: [] };
    this.boxes.push(box);
    return box;
  }

  /** What follows `participant` or `actor`; gives the name that messages use. */
  private declaration(word: 'participant' | 'actor', cursor: Cursor): string {
    const start = cursor.at;
    let rest = cursor.rest();
    let config = '';
    let alias = '';
    const braces = rest.indexOf('@{');
    if (braces >= 0) {
      const close = rest.indexOf('}', braces);
      if (close < 0) cursor.fail('The "}" is missing', start + braces);
      config = rest.slice(braces + 2, close);
      const after = rest.slice(close + 1).trim();
      const named = /^as(?:\s+|$)([^]*)$/i.exec(after);
      if (after && !named) cursor.fail('"as" is expected', start + close + 1);
      alias = named?.[1] ?? '';
      rest = rest.slice(0, braces);
    } else {
      const named = /^(\S+)\s+as(?:\s+|$)([^]*)$/i.exec(rest);
      if (named) [, rest = '', alias = ''] = named;
    }
    const key = this.name(rest, cursor, start);
    const draft = this.declare(key);
    const box = this.open.at(-1)?.box;
    if (box && !this.boxed.has(key)) {
      this.boxed.set(key, box);
      box.members.push(key);
    }
    let type: string = word;
    for (const [, field, value = ''] of config.matchAll(
      /(?:^|,)\s*"?(type|alias)"?\s*:\s*("[^"]*"|[^,"]*)/g,
    )) {
      const plain = value.replace(/^"|"$/g, '').trim();
      if (field === 'type') type = plain.toLowerCase();
      else alias ||= plain;
    }
    if ((PARTICIPANT_KINDS as readonly string[]).includes(type)) {
      draft.kind = type as ParticipantKind;
    } else {
      this.found.add(type === 'collections' || type === 'queue' ? 'kinds' : 'settings');
      draft.kind = 'participant';
    }
    const name = say(alias);
    if (name) draft.name = name;
    return key;
  }

  private activate(key: string): void {
    this.declare(key);
    const message = this.activatable;
    if (message?.to === key && !message.activate) message.activate = true;
    else this.found.add('activations');
  }

  private deactivate(key: string): void {
    this.declare(key);
    const message = this.activatable;
    if (message?.kind !== 'reply' || message.from !== key) this.deactivated.add(key);
  }

  private note(cursor: Cursor): void {
    const start = cursor.at;
    const side = cursor.match(SIDE)?.[1]?.toLowerCase();
    if (!side) cursor.fail('"over", "left of" or "right of" is expected', start);
    cursor.space();
    const colon = cursor.text.indexOf(':', cursor.at);
    if (colon < 0) cursor.fail('A ":" and the text of the note are expected', cursor.text.length);
    const at = cursor.at;
    const names = cursor.text
      .slice(at, colon)
      .split(',')
      .map((name) => this.name(name, cursor, at));
    cursor.at = colon + 1;
    const text = say(cursor.rest());
    if (!text) cursor.fail('A note needs a text', colon);
    for (const name of names) this.declare(name);
    if (side !== 'over') this.found.add('sides');
    this.noted.push({ on: [...new Set(names)], after: this.previous, text });
  }

  /** `A->>+B: text`. */
  private message(cursor: Cursor): void {
    const start = cursor.at;
    const { text } = cursor;
    const colon = text.indexOf(':', start);
    let arrow = '';
    let at = start;
    for (const stop = colon < 0 ? text.length : colon; at < stop; at++) {
      if (!'-<\\/'.includes(text[at]!)) continue;
      arrow = ARROWS.find((one) => text.startsWith(one, at)) ?? '';
      if (arrow) break;
    }
    if (!arrow) cursor.fail('This is no statement of a sequence diagram', start);
    let left = text.slice(start, at).trim();
    if (left.endsWith('()')) {
      left = left.slice(0, -2);
      this.found.add('central');
    }
    const from = this.name(left, cursor, start);
    cursor.at = at + arrow.length;
    cursor.space();
    if (cursor.take('()')) {
      this.found.add('central');
      cursor.space();
    }
    const activation = cursor.take('+') ? '+' : cursor.take('-') ? '-' : '';
    cursor.space();
    if (colon < 0) cursor.fail('A ":" and the text of the message are expected', text.length);
    const nameAt = cursor.at;
    let right = text.slice(nameAt, colon).trim();
    if (right.startsWith('()')) {
      right = right.slice(2);
      this.found.add('central');
    }
    const to = this.name(right, cursor, nameAt);
    cursor.at = colon + 1;
    this.add(from, to, arrow, activation, say(cursor.rest()), cursor, start);
  }

  private add(
    left: string,
    right: string,
    arrow: string,
    activation: '+' | '-' | '',
    text: string,
    cursor: Cursor,
    at: number,
  ): void {
    const { list, depth } = this.current();
    this.fit(depth + 1, cursor, at);
    this.declare(left);
    this.declare(right);
    // A half arrow that begins with its head points to the left.
    const reversed = /^[/\\]/.test(arrow);
    const [from, to] = reversed ? [right, left] : [left, right];

    let kind: MessageKind = arrow.includes('--') ? 'reply' : 'async';
    if (arrow === '->>' || arrow === '->' || arrow === '<<->>') kind = 'sync';
    if (arrow === '->' || arrow === '-->') this.found.add('noHead');
    else if (arrow.endsWith('x')) this.found.add('crosses');
    else if (arrow.startsWith('<<')) this.found.add('twoWay');
    else if (/[|\\/]/.test(arrow)) this.found.add('halves');

    if (this.creating.delete(to)) kind = 'create';
    else if (this.destroying.delete(to)) kind = 'destroy';
    if (this.creating.delete(from) || this.destroying.delete(from)) this.found.add('creations');
    // Whatever goes on after a `deactivate` shows that the activation did not last to the end.
    if (this.deactivated.size > 0) this.found.add('deactivations');

    const message: DraftMessage = { id: '', from, to, ...(text && { text }), kind };
    list.push(message);
    this.previous = this.activatable = message;
    // `+` activates the receiver as written, `-` ends an activation of the sender.
    if (activation === '+') this.activate(right);
    else if (activation === '-') this.deactivate(left);
  }

  /**
   * The participants in the order they are first named. One that was named before its box follows the
   * others of the box, as those of a group stand beside each other.
   */
  private ordered(): (readonly [string, Draft])[] {
    return [...this.participants].flatMap(([key, draft]) => {
      const members = this.boxed.get(key)?.members;
      if (!members) return [[key, draft] as const];
      if (members[0] !== key) return [];
      return members.map((member) => [member, this.participants.get(member)!] as const);
    });
  }

  private model(fallback: string): SequenceDiagram {
    const id = ids();
    const participantIds = new Map<string, string>();
    const participants = this.ordered().map(([key, { name, kind }]) => {
      const own = id(key);
      participantIds.set(key, own);
      return { id: own, name, kind };
    });
    let count = 0;
    const items = (list: readonly DraftItem[]): SequenceItem[] =>
      list.map((item) => {
        if (!('fragment' in item)) {
          item.id = id(`m${++count}`);
          const { from, to } = item;
          return { ...item, from: participantIds.get(from)!, to: participantIds.get(to)! };
        }
        const { fragment, label } = item;
        const messages = items(item.messages);
        const branches: Branch[] = item.else.map((branch) => ({
          ...(branch.label && { label: branch.label }),
          messages: items(branch.messages),
        }));
        return {
          fragment,
          ...(label && { label }),
          messages,
          ...(branches.length > 0 && { else: branches }),
        };
      });
    const messages = items(this.messages);
    const groups = this.boxes.flatMap(({ name, color, members }): ParticipantGroup[] => {
      if (members.length === 0) {
        this.found.add('boxes');
        return [];
      }
      if (!name) this.found.add('unnamed');
      return [
        {
          id: id(name || 'Group'),
          name: name || 'Group',
          ...(color && { color }),
          participants: members.map((member) => participantIds.get(member)!),
        },
      ];
    });
    const notes: Note[] = this.noted.map(({ on, after, text }) => ({
      on: on.map((name) => participantIds.get(name)!),
      ...(after && { after: after.id }),
      text,
    }));
    const diagram: SequenceDiagram = {
      kind: SEQUENCE_DIAGRAM_KIND,
      version: SEQUENCE_DIAGRAM_VERSION,
      name: this.title || fallback || 'Untitled',
      ...(this.numbered && { numbered: true }),
      participants,
      ...(groups.length > 0 && { groups }),
      messages,
      ...(notes.length > 0 && { notes }),
    };
    if (!this.description) return diagram;
    // The writer ends `accDescr` with a sentence on what is drawn, which is no description.
    const sentence = describeSequenceDiagram(diagram);
    let description = this.description === sentence ? '' : this.description;
    if (description.endsWith(` ${sentence}`)) {
      description = description.slice(0, -sentence.length - 1).trim();
    }
    if (!description) return diagram;
    const { kind, version, name, ...rest } = diagram;
    return { kind, version, name, description, ...rest };
  }

  private notes(): string[] {
    return (Object.keys(NOTES) as Left[])
      .filter((note) => this.found.has(note))
      .map((note) => NOTES[note]);
  }
}

function own<T>(record: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

/**
 * Where the statement that begins at `from` ends: at a `;` or a `#` that is no part of an entity
 * code. The settings of a participant, `@{ … }`, are taken as a whole.
 */
function statementEnd(text: string, from: number): number {
  const declares = /^(?:create\s+)?(?:participant|actor)\s/i.test(text.slice(from, from + 40));
  for (let at = from; at < text.length; at++) {
    const c = text[at];
    if (c === ';') return at;
    if (c === '#') {
      ENTITY.lastIndex = at;
      if (!ENTITY.test(text)) return at;
      at = ENTITY.lastIndex - 1;
    } else if (declares && c === '@' && text[at + 1] === '{') {
      const close = text.indexOf('}', at);
      if (close < 0) return text.length;
      at = close;
    }
  }
  return text.length;
}

/**
 * A sequence diagram from the Mermaid text of a `sequenceDiagram`. `name` is the name of the diagram
 * when the text has no title. The notes say what Cartouche has no place for, once per kind of thing.
 *
 * @throws DiagramFormatError with the line and column in `range`
 */
export function readSequenceDiagramMermaid(
  text: string,
  { name = '' }: { readonly name?: string } = {},
): Imported<SequenceDiagram> {
  return new Reader(text).read(name);
}
