// A reader of our own for PlantUML sequence diagrams. It reads foreign text: every step goes forward,
// so that the time grows linearly with the input, and all it throws is a `DiagramFormatError` with a
// position. Nothing is loaded and nothing of the preprocessor is run.

import {
  DiagramFormatError,
  type Imported,
  type Importer,
  type NodeColor,
  YAML_LIMITS,
} from '@gravionlabs/cartouche-format';
import type { Cursor } from '@gravionlabs/cartouche-drawing/mermaid-source';
import {
  decodePlantUml,
  plantUmlDiagram,
  plantUmlTitle,
} from '@gravionlabs/cartouche-drawing/plantuml-source';
import { PLANTUML_FILE_PATTERNS } from '../class/plantuml-read';
import { plantUmlKindOf } from '../plantuml-kind';
import { cssColor } from './mermaid-box';
import { Activations } from './plantuml-activations';
import { type ArrowNote, type PlantUmlArrow, readPlantUmlArrow } from './plantuml-arrows';
import {
  type Draft,
  type DraftBox,
  type DraftBranch,
  type DraftEntry,
  type DraftFragment,
  type DraftItem,
  type DraftMessage,
  type DraftNote,
  type DraftRef,
  plantUmlModel,
  type Open,
} from './plantuml-model';
import {
  NAME,
  QUOTED,
  WORD,
  SIDE,
  OF,
  OUTSIDE_LEFT,
  OUTSIDE_RIGHT,
  LIFELINE,
  COLOR,
  STEREOTYPE,
  ORDER,
  URL,
  LINKS,
  ANCHOR,
  DURATION,
  SPACING,
  END_NOTE,
  END_REF,
  BRACKETS,
  GROUP_WORD,
  COLLECTIONS,
  DECLARATIONS,
  ENDS,
} from './plantuml-patterns';
import {
  FRAGMENT_KINDS,
  type FragmentKind,
  type MessageKind,
  type ParticipantKind,
  type SequenceDiagram,
} from './model';

/** PlantUML sequence diagrams as an importer of the kind. It reads the first of the files it gets. */
export const sequenceDiagramPlantUmlImporter: Importer<SequenceDiagram> = {
  id: 'plantuml',
  label: 'PlantUML',
  filePatterns: PLANTUML_FILE_PATTERNS,
  accepts: ([file]) => {
    try {
      return plantUmlKindOf(plantUmlDiagram(file?.content ?? '')).kind === 'sequence';
    } catch (error) {
      if (error instanceof DiagramFormatError) return false;
      throw error;
    }
  },
  import([file]) {
    if (!file) throw new DiagramFormatError('There is no file to read.');
    return readSequenceDiagramPlantUml(file.content, {
      name: file.name.replace(/\.[^.]*$/, ''),
    });
  },
};

/** What is left out or read as something else, in the order the notes are given. */
const NOTES = {
  boxes: 'Boxes without participants are left out.',
  unnamed: 'Boxes without a name are called "Group".',
  colors: 'Colors of boxes that are not a name or a hexadecimal value are left out.',
  kinds: 'Collections and queues are read as participants.',
  participantColors: 'Colors of participants are left out.',
  stereotypes: 'Stereotypes of participants are left out.',
  groups: 'Groups are read as the fragment their first word names, else as "opt".',
  autonumber: 'All messages are numbered from 1; a start, step or stop of autonumber is left out.',
  styles: 'Colors and other styles of arrows and activations are left out.',
  circles: 'Circles at the ends of arrows are left out.',
  crosses: 'Crosses of lost messages are drawn as arrowheads.',
  twoWay: 'Arrows with two ends keep only one of them.',
  halves: 'Half arrowheads are drawn as whole ones.',
  outside: 'Messages from or to outside the diagram are left out.',
  sides: 'Notes left or right are read as notes on a participant.',
  shapes: 'Shapes of hnote and rnote are drawn as notes.',
  noteColors: 'Colors of notes are left out.',
  dividers: 'Dividers (==) are left out.',
  delays: 'Delays (...) are left out.',
  spaces: 'Extra space (|||) is left out.',
  pages: 'Page breaks (newpage) are left out.',
  mainframe: 'The mainframe is left out.',
  anchors: 'Anchors and the durations between them are left out.',
  footbox: '"hide footbox" is left out.',
  links: 'Links are left out.',
  activations: 'Activations that no message to their participant starts are left out.',
  deactivations: 'An activation ends after the next reply of its participant; other ends are lost.',
  closed: 'A "--" where no activation is open is left out.',
  creations: 'A create or destroy without a message to its participant is left out.',
} as const satisfies Record<ArrowNote, string> & Record<string, string>;
type Left = keyof typeof NOTES;

const decoded = (raw: string): string => decodePlantUml(raw.replace(/\\n/g, '\n'));

class Reader {
  private next = 0;
  private title = '';
  private readonly participants = new Map<string, Draft>();
  private readonly boxes: DraftBox[] = [];
  /** The box each participant is in, by the name messages use. */
  private readonly boxed = new Map<string, DraftBox>();
  private readonly messages: DraftItem[] = [];
  private readonly open: Open[] = [];
  private readonly noted: DraftNote[] = [];
  private readonly found = new Set<Left>();
  private readonly creating = new Set<string>();
  /** Participants deactivated where no reply of theirs ends the activation. */
  private readonly deactivated = new Set<string>();
  /** The last message of all, which `destroy` belongs to. */
  private message: DraftMessage | undefined;
  /** The last message or reference, which a note follows. */
  private previous: DraftEntry | undefined;
  /** The last message as long as no block began or ended since: what `activate` belongs to. */
  private activatable: DraftMessage | undefined;
  private numbered = false;
  private readonly activations = new Activations();
  private autoactivated = false;
  /** The participant of the last message if that came from outside: `activate` may belong to it. */
  private incoming: string | undefined;

  constructor(
    private readonly lines: readonly Cursor[],
    private readonly last: Cursor,
  ) {}

  read(fallback: string): Imported<SequenceDiagram> {
    while (this.next < this.lines.length) {
      const cursor = this.lines[this.next++]!;
      if (!cursor.done()) this.statement(cursor);
    }
    const unclosed = this.open.at(-1);
    if (unclosed) {
      this.last.fail(`The "end${unclosed.box ? ' box' : ''}" of a block is missing`, 0);
    }
    if (this.creating.size > 0) this.found.add('creations');
    const model = plantUmlModel(
      {
        name: this.title || fallback || 'Untitled',
        numbered: this.numbered,
        participants: this.participants,
        boxes: this.boxes,
        boxed: this.boxed,
        messages: this.messages,
        noted: this.noted,
      },
      (what) => this.found.add(what),
    );
    return {
      model,
      notes: (Object.keys(NOTES) as Left[])
        .filter((note) => this.found.has(note))
        .map((note) => NOTES[note]),
    };
  }

  private end(cursor: Cursor): void {
    if (!cursor.done()) cursor.fail('Unexpected text');
  }

  /** A text as it is shown: a link is its label, or else its address. */
  private say(raw: string): string {
    return decoded(this.unlinked(raw));
  }

  private unlinked(raw: string): string {
    return raw.replace(LINKS, (_, link: string) => {
      this.found.add('links');
      const plain = link.replace(/\{[^{}]*\}/, '').trim();
      const space = plain.indexOf(' ');
      return space < 0 ? plain : plain.slice(space + 1).trim();
    });
  }

  /** Dividers, delays and space, which are not words. */
  private separator(cursor: Cursor): boolean {
    const line = cursor.text.slice(cursor.at).trim();
    let left: Left;
    if (line.startsWith('==') && line.endsWith('==')) left = 'dividers';
    else if (line.startsWith('...')) left = 'delays';
    else if (SPACING.test(line)) left = 'spaces';
    else return false;
    this.found.add(left);
    return true;
  }

  private statement(cursor: Cursor): void {
    if (cursor.match(ANCHOR)) {
      this.found.add('anchors');
      cursor.space();
      if (cursor.match(DURATION)) return;
    }
    const start = cursor.at;
    if (!this.open.at(-1)?.box && this.separator(cursor)) return;
    // A participant may be called like a keyword, so a message is looked for first.
    if (this.messageStatement(cursor)) return;
    cursor.at = start;
    const word = cursor.match(WORD)?.[0] ?? '';
    cursor.space();
    if (DECLARATIONS.includes(word)) {
      this.declaration(word, cursor);
    } else if ((FRAGMENT_KINDS as readonly string[]).includes(word)) {
      this.begin(word as FragmentKind, this.label(cursor), cursor, start);
    } else if (word === 'group') {
      this.group(cursor, start);
    } else if (word === 'else') {
      this.branch(this.label(cursor), cursor, start);
    } else if (word === 'end') {
      this.close(cursor, start);
    } else if (word === 'box') {
      this.box(cursor, start);
    } else if (this.open.at(-1)?.box) {
      cursor.fail('Only participants stand in a box', start);
    } else if (word === 'create') {
      this.create(cursor);
    } else if (word === 'destroy') {
      this.destroy(this.only(cursor));
    } else if (word === 'activate') {
      const name = this.name(cursor);
      if (cursor.match(COLOR)) this.found.add('styles');
      this.end(cursor);
      this.activate(name);
    } else if (word === 'deactivate') {
      this.deactivate(this.only(cursor));
    } else if (word === 'return') {
      this.answer(cursor, start);
    } else if (word === 'autoactivate') {
      const at = cursor.at;
      const value = cursor.rest();
      if (value !== 'on' && value !== 'off') cursor.fail('"on" or "off" is expected', at);
      this.autoactivated = value === 'on';
    } else if (word === 'note') {
      this.note(cursor, start);
    } else if (word === 'hnote' || word === 'rnote') {
      this.found.add('shapes');
      this.note(cursor, start);
    } else if (word === 'newpage') {
      this.found.add('pages');
    } else if (word === 'mainframe') {
      this.found.add('mainframe');
    } else if (word === 'hide' && cursor.rest() === 'footbox') {
      this.found.add('footbox');
    } else if (word === 'url' && /^(?:of|for)\s.*\]\]$/.test(cursor.rest())) {
      this.found.add('links');
    } else if (word === 'ref') {
      this.reference(cursor, start);
    } else if (word === 'autonumber') {
      this.autonumber(cursor.rest());
    } else if (word === 'title') {
      const title = cursor.rest();
      if (!title) cursor.fail('The title is written on the line of "title"', start);
      this.title = plantUmlTitle(this.unlinked(title));
    } else {
      cursor.fail('This statement is not read', start);
    }
  }

  /** The label of a fragment or branch, which is the rest of the line. */
  private label(cursor: Cursor): string {
    if (cursor.text[cursor.at] === '#') cursor.fail('Colors of blocks are not read');
    return this.say(cursor.rest());
  }

  /** `group label` or `group Title [label]`; the first word may name a kind of fragment. */
  private group(cursor: Cursor, at: number): void {
    const text = cursor.text.slice(cursor.at).trim();
    const label = this.label(cursor);
    const [, title = text, inner = ''] = BRACKETS.exec(text) ?? [];
    const word = GROUP_WORD.exec(title.trim());
    const named = word?.[1]?.toLowerCase();
    const fragment = FRAGMENT_KINDS.find((kind) => kind === named);
    this.found.add('groups');
    if (!fragment) this.begin('opt', label, cursor, at);
    else {
      const rest = title.trim().slice(word![0].length);
      this.begin(fragment, this.say([rest, inner].filter(Boolean).join(' ')), cursor, at);
    }
  }

  /** `return text`: the reply to the message that started the last open activation. */
  private answer(cursor: Cursor, at: number): void {
    if (cursor.match(COLOR)) this.found.add('styles');
    const text = this.say(cursor.rest());
    const activation = this.activations.last();
    if (!activation) cursor.fail('There is no activation for this "return" to end', at);
    const { of, caller } = activation;
    this.activations.end(of);
    if (caller === undefined) this.found.add('outside');
    else this.add(of, caller, { from: of, to: caller, text, kind: 'reply' }, cursor, at);
  }

  /** A name as statements call a participant: a word or a quoted text. */
  private name(cursor: Cursor): string {
    const at = cursor.at;
    const raw = cursor.match(QUOTED)?.[1] ?? cursor.match(NAME)?.[0] ?? '';
    const name = decodePlantUml(raw);
    if (!name) cursor.fail('A name of a participant is expected', at);
    cursor.space();
    return name;
  }

  /** The one name that ends a statement. */
  private only(cursor: Cursor): string {
    const name = this.name(cursor);
    this.end(cursor);
    return name;
  }

  private declare(key: string): Draft {
    let draft = this.participants.get(key);
    if (!draft) {
      draft = { name: key, kind: 'participant', order: 0 };
      this.participants.set(key, draft);
    }
    return draft;
  }

  /** `name`, `"Shown"`, and either of them `as` the other; gives the name that messages use. */
  private declaration(word: string, cursor: Cursor): string {
    const part = () => {
      const quoted = cursor.text[cursor.at] === '"';
      return { quoted, name: this.name(cursor) };
    };
    const first = part();
    const second = cursor.keyword('as') ? part() : undefined;
    const order = this.details(cursor);
    // Of two names the quoted one is shown; else the first. Messages use the other one.
    const [shown, key] = !second
      ? [first, first]
      : second.quoted && !first.quoted
        ? [second, first]
        : [first, second];
    const draft = this.declare(key.name);
    if (COLLECTIONS.includes(word)) {
      this.found.add('kinds');
      draft.kind = 'participant';
    } else draft.kind = word as ParticipantKind;
    if (order !== undefined) draft.order = order;
    // A declaration without `as` does not take back a name that one with it gave.
    if (second) draft.name = shown.name;
    const box = this.open.at(-1)?.box;
    if (box && !this.boxed.has(key.name)) {
      this.boxed.set(key.name, box);
      box.members.push(key.name);
    }
    return key.name;
  }

  /** What may follow the names of a declaration; gives the value of `order`. */
  private details(cursor: Cursor): number | undefined {
    let order: number | undefined;
    while (!cursor.done()) {
      const value = cursor.match(ORDER)?.[1];
      if (value !== undefined) order = Number(value);
      else if (cursor.match(STEREOTYPE)) this.found.add('stereotypes');
      else if (cursor.match(URL)) this.found.add('links');
      else if (cursor.match(COLOR)) this.found.add('participantColors');
      else cursor.fail('Unexpected text');
    }
    return order;
  }

  /** `create name` or `create <kind> name`; the next message to it creates it. */
  private create(cursor: Cursor): void {
    const start = cursor.at;
    const word = cursor.match(WORD)?.[0] ?? '';
    cursor.space();
    let kind: string | undefined;
    // Without a name after it the word is the name itself.
    if (DECLARATIONS.includes(word) && !cursor.done()) kind = word;
    else cursor.at = start;
    if (kind) this.creating.add(this.declaration(kind, cursor));
    else {
      const name = this.name(cursor);
      const order = this.details(cursor);
      const draft = this.declare(name);
      if (order !== undefined) draft.order = order;
      this.creating.add(name);
    }
  }

  private destroy(key: string): void {
    this.declare(key);
    this.deactivated.delete(key);
    this.activations.endAll(key);
    const message = this.message;
    if (message?.to === key && message.kind !== 'create' && message.kind !== 'destroy') {
      message.kind = 'destroy';
    } else this.found.add('creations');
  }

  private activate(key: string): void {
    this.declare(key);
    const message = this.activatable;
    if (message?.to === key && !message.activate) {
      message.activate = true;
      this.activations.start(key, message.from);
    } else {
      this.found.add('activations');
      if (this.incoming === key) {
        this.incoming = undefined;
        this.activations.start(key, undefined);
      }
    }
  }

  private deactivate(key: string): void {
    this.declare(key);
    this.activations.end(key);
    const message = this.activatable;
    if (message?.kind !== 'reply' || message.from !== key) this.deactivated.add(key);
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
    if (this.open.at(-1)?.box) cursor.fail('Only participants stand in a box', at);
    const { list, depth } = this.current();
    // The fragment and its list of messages.
    this.fit(depth + 2, cursor, at);
    const draft: DraftFragment = { fragment, label, messages: [], else: [] };
    list.push(draft);
    this.open.push({ draft, list: draft.messages, depth: depth + 2, outer: depth });
    this.activatable = undefined;
  }

  private branch(label: string, cursor: Cursor, at: number): void {
    const block = this.open.at(-1);
    if (!block?.draft) cursor.fail('This "else" belongs to no block', at);
    // The fragment, its list of branches, the branch and its list of messages.
    const depth = block.outer + 4;
    this.fit(depth, cursor, at);
    const branch: DraftBranch = { label, messages: [] };
    block.draft.else.push(branch);
    this.open[this.open.length - 1] = { ...block, list: branch.messages, depth };
    this.activatable = undefined;
  }

  /** `end` of a fragment, or `end box`. */
  private close(cursor: Cursor, at: number): void {
    const box = cursor.keyword('box');
    // `end loop`, `end group` and the like close a fragment too.
    if (!box && !cursor.done()) {
      const start = cursor.at;
      if (!ENDS.includes(cursor.rest())) cursor.fail('Unexpected text', start);
    }
    this.end(cursor);
    const block = this.open.pop();
    if (!block) cursor.fail('There is nothing for this "end" to close', at);
    if (box !== Boolean(block.box)) {
      cursor.fail(`"end${block.box ? ' box' : ''}" is expected here`, at);
    }
    this.activatable = undefined;
  }

  /** `box`, `box "Name" #color` or `box Name`. */
  private box(cursor: Cursor, at: number): void {
    if (this.open.length > 0) cursor.fail('A box stands in no other block', at);
    const start = cursor.at;
    let name = cursor.rest();
    let color: NodeColor | undefined;
    const hash = name.lastIndexOf('#');
    if (hash >= 0 && (hash === 0 || /\s/.test(name[hash - 1]!)) && !/\s|"/.test(name.slice(hash))) {
      color = this.color(name.slice(hash + 1));
      name = name.slice(0, hash).trim();
    }
    if (name.startsWith('"')) {
      if (name.length < 2 || name.indexOf('"', 1) !== name.length - 1) {
        cursor.fail('The name of a box is one quoted text', start);
      }
      name = name.slice(1, -1);
    }
    const box: DraftBox = { name: this.say(name), ...(color && { color }), members: [] };
    this.boxes.push(box);
    this.open.push({ box, list: this.messages, depth: 2, outer: 2 });
  }

  private color(value: string): NodeColor | undefined {
    if (/^[0-9a-f]{6}$/i.test(value)) return `#${value}`;
    if (/^[0-9a-f]{3}$/i.test(value)) return `#${value.replace(/./g, '$&$&')}`;
    if (value.toLowerCase() === 'transparent') return undefined;
    const named = cssColor(value);
    if (!named) this.found.add('colors');
    return named;
  }

  /** `A -> B : text`; false when the line does not begin with an end and an arrow. */
  private messageStatement(cursor: Cursor): boolean {
    const start = cursor.at;
    const outside = Boolean(cursor.match(OUTSIDE_LEFT));
    if (!outside && !cursor.match(QUOTED) && !cursor.match(NAME)) return false;
    cursor.space();
    if (!readPlantUmlArrow(cursor)) return false;
    if (this.open.at(-1)?.box) cursor.fail('Only participants stand in a box', start);
    cursor.at = start;
    const end = (pattern: RegExp): string | undefined => {
      if (!cursor.match(pattern)) return this.name(cursor);
      cursor.space();
      return undefined;
    };
    const left = end(OUTSIDE_LEFT);
    const arrow = readPlantUmlArrow(cursor)!;
    cursor.space();
    if (cursor.match(ANCHOR)) this.found.add('anchors');
    cursor.space();
    const right = end(OUTSIDE_RIGHT);
    const lifeline = cursor.match(LIFELINE)?.[0];
    cursor.space();
    if (cursor.match(COLOR)) this.found.add('styles');
    cursor.space();
    if (cursor.match(URL)) this.found.add('links');
    cursor.space();
    let text = '';
    if (cursor.take(':')) text = this.say(cursor.rest());
    this.end(cursor);
    const [sender, receiver] = arrow.reversed ? [right, left] : [left, right];
    if (sender === undefined || receiver === undefined) {
      this.fromOutside(sender, receiver, lifeline);
      return true;
    }
    for (const note of arrow.notes) this.found.add(note);
    const message = this.add(
      left!,
      right!,
      { from: sender, to: receiver, text, kind: arrow.kind },
      cursor,
      start,
    );
    this.lifelines(message, lifeline, arrow);
    return true;
  }

  /** A message with an end outside of the diagram; only what it does to lifelines is kept. */
  private fromOutside(
    sender: string | undefined,
    receiver: string | undefined,
    lifeline = '',
  ): void {
    this.found.add('outside');
    this.message = this.activatable = undefined;
    this.incoming = receiver;
    if (receiver !== undefined) {
      this.declare(receiver);
      // It starts no activation that is drawn, but a `return` may end it.
      if (lifeline.includes('++')) this.activations.start(receiver, undefined);
    }
    if (sender !== undefined) {
      this.declare(sender);
      if (lifeline.includes('--')) this.minus(sender);
    }
  }

  /** `++`, `--`, `**` and `!!` after a message, and what `autoactivate` does without them. */
  private lifelines(
    message: DraftMessage,
    lifeline: string | undefined,
    arrow: PlantUmlArrow,
  ): void {
    const { from, to } = message;
    if (lifeline === undefined) {
      if (!this.autoactivated || arrow.crossed) return;
      if (message.kind !== 'reply') this.activate(to);
      else this.activations.end(from);
      return;
    }
    if (lifeline === '**') message.kind = 'create';
    if (lifeline === '!!') this.destroy(to);
    // `--++` and `++--` are done in the order they are written.
    for (const part of lifeline.match(/\+\+|--/g) ?? []) {
      if (part === '++') this.activate(to);
      else this.minus(from);
    }
  }

  /** `--`: ends an activation of the sender of the last message. */
  private minus(key: string): void {
    if (!this.activations.end(key)) this.found.add('closed');
    else if (this.message?.kind !== 'reply' || this.message.from !== key) this.deactivated.add(key);
  }

  private add(
    left: string,
    right: string,
    { from, to, text, kind }: { from: string; to: string; text: string; kind: MessageKind },
    cursor: Cursor,
    at: number,
  ): DraftMessage {
    const { list, depth } = this.current();
    this.fit(depth + 1, cursor, at);
    this.declare(left);
    this.declare(right);
    // Whatever goes on after a `deactivate` shows that the activation did not last to the end.
    if (this.deactivated.size > 0) this.found.add('deactivations');
    const message: DraftMessage = {
      id: '',
      from,
      to,
      ...(text && { text }),
      kind: this.creating.delete(to) ? 'create' : kind,
    };
    if (this.creating.delete(from)) this.found.add('creations');
    list.push(message);
    this.message = this.previous = this.activatable = message;
    this.incoming = undefined;
    return message;
  }

  /** The names, and the text after the colon or on the lines up to `end`. */
  private noteText(
    cursor: Cursor,
    named: boolean,
    end: RegExp,
    closing: string,
  ): { names: string[]; text: string } {
    const names: string[] = [];
    if (named) {
      do {
        cursor.space();
        names.push(this.name(cursor));
      } while (cursor.take(','));
    }
    if (cursor.match(COLOR)) this.found.add('noteColors');
    cursor.space();
    const colon = cursor.at;
    let text: string;
    if (cursor.take(':')) text = this.say(cursor.rest());
    else {
      if (!cursor.done()) cursor.fail('A ":" or the end of the line is expected');
      text = this.block(end, closing);
    }
    if (!text) cursor.fail('A text is expected', colon);
    return { names: [...new Set(names)], text };
  }

  /** The lines up to the one that ends a note or reference, without their indentation. */
  private block(end: RegExp, closing: string): string {
    const lines: string[] = [];
    while (this.next < this.lines.length) {
      const line = this.lines[this.next++]!.text.trim();
      if (end.test(line)) return this.say(lines.join('\n'));
      lines.push(line);
    }
    return this.last.fail(`The "${closing}" is missing`, 0);
  }

  /** `note over A, B : text`, `note left of A : text` and `note right : text`, or on more lines. */
  private note(cursor: Cursor, at: number): void {
    const place = cursor.at;
    const side = cursor.match(SIDE)?.[1] as 'over' | 'left' | 'right' | undefined;
    if (!side) cursor.fail('"over", "left" or "right" is expected', place);
    cursor.space();
    const of = side !== 'over' && Boolean(cursor.match(OF));
    const { names, text } = this.noteText(cursor, side === 'over' || of, END_NOTE, 'end note');
    if (side !== 'over') {
      if (names.length > 1) cursor.fail('A note left or right is of one participant', at);
      if (!of && !this.previous) cursor.fail('There is no message for this note to be beside', at);
      this.found.add('sides');
    }
    for (const name of names) this.declare(name);
    this.noted.push({
      on: names,
      ...(side !== 'over' && { side }),
      after: this.previous,
      text,
    });
  }

  /** `ref over A, B : text`, or with the text on the lines up to `end ref`. */
  private reference(cursor: Cursor, at: number): void {
    const place = cursor.at;
    if (cursor.match(SIDE)?.[1] !== 'over') cursor.fail('"over" is expected', place);
    const { names, text } = this.noteText(cursor, true, END_REF, 'end ref');
    const { list, depth } = this.current();
    // The reference and the list of its participants.
    this.fit(depth + 2, cursor, at);
    for (const name of names) this.declare(name);
    const ref: DraftRef = { id: '', ref: text, over: names };
    list.push(ref);
    this.previous = ref;
    this.activatable = undefined;
  }

  /** `autonumber`, `autonumber <start> <step>`, `autonumber stop` or `autonumber resume`. */
  private autonumber(rest: string): void {
    const args = rest.split(/\s+/).filter(Boolean);
    if (args[0] === 'stop') {
      if (this.numbered) this.found.add('autonumber');
      return;
    }
    // Numbering that begins partway, or with another start or step, is not that of the diagram.
    if (this.message || args.some((arg) => arg !== '1')) this.found.add('autonumber');
    this.numbered = true;
  }
}

/**
 * A sequence diagram from PlantUML text. `name` is the name of the diagram when the text has no
 * title. The notes say what Cartouche has no place for, once per kind of thing.
 *
 * @throws DiagramFormatError with the line and column in `range`
 */
export function readSequenceDiagramPlantUml(
  text: string,
  { name = '' }: { readonly name?: string } = {},
): Imported<SequenceDiagram> {
  const diagram = plantUmlDiagram(text);
  const { kind, line } = plantUmlKindOf(diagram);
  if (line && kind !== 'sequence') {
    throw new DiagramFormatError(
      `This is not a sequence diagram, and of PlantUML only class and sequence diagrams are read; "${line.text}" says so`,
      [],
      { line: line.number, column: 1, endLine: line.number, endColumn: 2 },
    );
  }
  return new Reader(diagram.body, diagram.end).read(name);
}
