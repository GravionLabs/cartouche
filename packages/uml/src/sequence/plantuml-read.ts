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
import { type Cursor, ids } from '@gravionlabs/cartouche-drawing/mermaid-source';
import {
  decodePlantUml,
  plantUmlDiagram,
  plantUmlTitle,
} from '@gravionlabs/cartouche-drawing/plantuml-source';
import { PLANTUML_FILE_PATTERNS } from '../class/plantuml-read';
import { plantUmlKindOf } from '../plantuml-kind';
import { cssColor } from './mermaid-box';
import {
  type Branch,
  FRAGMENT_KINDS,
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
  autonumber: 'All messages are numbered from 1; a start, step or stop of autonumber is left out.',
  sides: 'Notes left or right are read as notes on a participant.',
  activations: 'Activations that no message to their participant starts are left out.',
  deactivations: 'An activation ends after the next reply of its participant; other ends are lost.',
  creations: 'A create or destroy without a message to its participant is left out.',
} as const;
type Left = keyof typeof NOTES;

interface Draft {
  name: string;
  kind: ParticipantKind;
}

type DraftMessage = { -readonly [K in keyof Message]: Message[K] };

/** A reference; its participants are still the names the text uses. */
interface DraftRef {
  id: string;
  readonly ref: string;
  readonly over: readonly string[];
}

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

type DraftItem = DraftMessage | DraftRef | DraftFragment;
type DraftEntry = DraftMessage | DraftRef;

interface DraftNote {
  /** Empty for a note that says only a side: it stands beside the entry before it. */
  readonly on: readonly string[];
  readonly side?: 'left' | 'right';
  readonly after: DraftEntry | undefined;
  readonly text: string;
}

interface DraftBox {
  readonly name: string;
  readonly color?: NodeColor;
  /** The names messages use, in the order they are in the box. */
  readonly members: string[];
}

interface Open {
  /** Absent for a box. */
  readonly draft?: DraftFragment;
  /** Only of a box. */
  readonly box?: DraftBox;
  /** Where messages go, and how many collections of the file are around that list, itself counted. */
  readonly list: DraftItem[];
  readonly depth: number;
  /** The depth of the list the block stands in. */
  readonly outer: number;
}

// All patterns are sticky and cannot backtrack: each character fits one branch only.
const NAME = /(?:[\p{L}\p{M}\p{N}_]|\.(?=[\p{L}\p{N}_]))+/uy;
const QUOTED = /"([^"]*)"/y;
/** A solid or dotted line with a filled or an open head, to the right or to the left. */
const ARROW = /<<--|<<-|<--|<-|-->>|-->|->>|->/y;
const WORD = /[a-z]+(?![\p{L}\p{N}_])/uy;
const SIDE = /(over|left|right)(?![\p{L}\p{N}_])/uy;
const OF = /of(?![\p{L}\p{N}_])/uy;

const say = (raw: string): string => decodePlantUml(raw.replace(/\\n/g, '\n'));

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
    return {
      model: this.model(fallback),
      notes: (Object.keys(NOTES) as Left[])
        .filter((note) => this.found.has(note))
        .map((note) => NOTES[note]),
    };
  }

  private end(cursor: Cursor): void {
    if (!cursor.done()) cursor.fail('Unexpected text');
  }

  private statement(cursor: Cursor): void {
    const start = cursor.at;
    // A participant may be called like a keyword, so a message is looked for first.
    if (this.messageStatement(cursor)) return;
    cursor.at = start;
    const word = cursor.match(WORD)?.[0] ?? '';
    cursor.space();
    if ((PARTICIPANT_KINDS as readonly string[]).includes(word)) {
      this.declaration(word as ParticipantKind, cursor);
    } else if ((FRAGMENT_KINDS as readonly string[]).includes(word)) {
      this.begin(word as FragmentKind, this.label(cursor), cursor, start);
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
      this.activate(this.only(cursor));
    } else if (word === 'deactivate') {
      this.deactivate(this.only(cursor));
    } else if (word === 'note') {
      this.note(cursor, start);
    } else if (word === 'ref') {
      this.reference(cursor, start);
    } else if (word === 'autonumber') {
      this.autonumber(cursor.rest());
    } else if (word === 'title') {
      const title = cursor.rest();
      if (!title) cursor.fail('The title is written on the line of "title"', start);
      this.title = plantUmlTitle(title);
    } else {
      cursor.fail('This statement is not read', start);
    }
  }

  /** The label of a fragment or branch, which is the rest of the line. */
  private label(cursor: Cursor): string {
    if (cursor.text[cursor.at] === '#') cursor.fail('Colors of blocks are not read');
    return say(cursor.rest());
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
      draft = { name: key, kind: 'participant' };
      this.participants.set(key, draft);
    }
    return draft;
  }

  /** `name`, `"Shown"`, and either of them `as` the other; gives the name that messages use. */
  private declaration(kind: ParticipantKind, cursor: Cursor): string {
    const part = () => {
      const quoted = cursor.text[cursor.at] === '"';
      return { quoted, name: this.name(cursor) };
    };
    const first = part();
    const second = cursor.keyword('as') ? part() : undefined;
    this.end(cursor);
    // Of two names the quoted one is shown; else the first. Messages use the other one.
    const [shown, key] = !second
      ? [first, first]
      : second.quoted && !first.quoted
        ? [second, first]
        : [first, second];
    const draft = this.declare(key.name);
    draft.kind = kind;
    // A declaration without `as` does not take back a name that one with it gave.
    if (second) draft.name = shown.name;
    const box = this.open.at(-1)?.box;
    if (box && !this.boxed.has(key.name)) {
      this.boxed.set(key.name, box);
      box.members.push(key.name);
    }
    return key.name;
  }

  /** `create name` or `create <kind> name`; the next message to it creates it. */
  private create(cursor: Cursor): void {
    const start = cursor.at;
    const word = cursor.match(WORD)?.[0] ?? '';
    cursor.space();
    let kind: ParticipantKind | undefined;
    // Without a name after it the word is the name itself.
    if ((PARTICIPANT_KINDS as readonly string[]).includes(word) && !cursor.done()) {
      kind = word as ParticipantKind;
    } else cursor.at = start;
    if (kind) this.creating.add(this.declaration(kind, cursor));
    else {
      const name = this.only(cursor);
      this.declare(name);
      this.creating.add(name);
    }
  }

  private destroy(key: string): void {
    this.declare(key);
    this.deactivated.delete(key);
    const message = this.message;
    if (message?.to === key && message.kind !== 'create' && message.kind !== 'destroy') {
      message.kind = 'destroy';
    } else this.found.add('creations');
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
    const box: DraftBox = { name: say(name), ...(color && { color }), members: [] };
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

  /** `A -> B : text`; false when the line does not begin with a name and an arrow. */
  private messageStatement(cursor: Cursor): boolean {
    const start = cursor.at;
    if (!cursor.match(QUOTED) && !cursor.match(NAME)) return false;
    cursor.space();
    if (!cursor.match(ARROW)) return false;
    if (this.open.at(-1)?.box) cursor.fail('Only participants stand in a box', start);
    cursor.at = start;
    const left = this.name(cursor);
    const arrow = cursor.match(ARROW)![0];
    cursor.space();
    const right = this.name(cursor);
    let text = '';
    if (cursor.take(':')) text = say(cursor.rest());
    this.end(cursor);
    const reversed = arrow.startsWith('<');
    const [from, to] = reversed ? [right, left] : [left, right];
    let kind: MessageKind = 'sync';
    if (arrow.includes('--')) kind = 'reply';
    else if (arrow === '->>' || arrow === '<<-') kind = 'async';
    this.add(left, right, { from, to, text, kind }, cursor, start);
    return true;
  }

  private add(
    left: string,
    right: string,
    { from, to, text, kind }: { from: string; to: string; text: string; kind: MessageKind },
    cursor: Cursor,
    at: number,
  ): void {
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
  }

  /** The names before the colon, and the text after it. */
  private noteText(cursor: Cursor, named: boolean): { names: string[]; text: string } {
    const names: string[] = [];
    if (named) {
      do {
        cursor.space();
        names.push(this.name(cursor));
      } while (cursor.take(','));
    }
    const colon = cursor.at;
    if (!cursor.take(':')) cursor.fail('A ":" and the text on the same line are expected');
    const text = say(cursor.rest());
    if (!text) cursor.fail('A text is expected', colon);
    return { names: [...new Set(names)], text };
  }

  /** `note over A, B : text`, `note left of A : text` and `note right : text`. */
  private note(cursor: Cursor, at: number): void {
    const place = cursor.at;
    const side = cursor.match(SIDE)?.[1] as 'over' | 'left' | 'right' | undefined;
    if (!side) cursor.fail('"over", "left" or "right" is expected', place);
    cursor.space();
    const of = side !== 'over' && Boolean(cursor.match(OF));
    const { names, text } = this.noteText(cursor, side === 'over' || of);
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

  /** `ref over A, B : text`. */
  private reference(cursor: Cursor, at: number): void {
    const place = cursor.at;
    if (cursor.match(SIDE)?.[1] !== 'over') cursor.fail('"over" is expected', place);
    const { names, text } = this.noteText(cursor, true);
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
    /** Where each participant stands, from the left. */
    const places = new Map<string, number>();
    const participants = this.ordered().map(([key, { name, kind }], place) => {
      const own = id(key);
      participantIds.set(key, own);
      places.set(key, place);
      return { id: own, name, kind };
    });
    const idOf = (key: string) => participantIds.get(key)!;
    const entryIds = new Map<DraftEntry, string>();
    let messages = 0;
    let references = 0;
    const items = (list: readonly DraftItem[]): SequenceItem[] =>
      list.map((item) => {
        if ('fragment' in item) {
          const { fragment, label } = item;
          const inner = items(item.messages);
          const branches: Branch[] = item.else.map((branch) => ({
            ...(branch.label && { label: branch.label }),
            messages: items(branch.messages),
          }));
          return {
            fragment,
            ...(label && { label }),
            messages: inner,
            ...(branches.length > 0 && { else: branches }),
          };
        }
        const own = id('ref' in item ? `r${++references}` : `m${++messages}`);
        entryIds.set(item, own);
        if ('ref' in item) return { id: own, ref: item.ref, over: item.over.map(idOf) };
        return { ...item, id: own, from: idOf(item.from), to: idOf(item.to) };
      });
    const written = items(this.messages);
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
          participants: members.map(idOf),
        },
      ];
    });
    /** The end of the entry that is furthest to this side. */
    const beside = (entry: DraftEntry, side: 'left' | 'right'): string => {
      const ends = 'ref' in entry ? entry.over : [entry.from, entry.to];
      return ends.reduce((found, end) =>
        places.get(end)! < places.get(found)! === (side === 'left') ? end : found,
      );
    };
    const notes: Note[] = this.noted.map(({ on, side, after, text }) => ({
      on: (on.length > 0 ? on : [beside(after!, side!)]).map(idOf),
      ...(after && { after: entryIds.get(after)! }),
      text,
    }));
    return {
      kind: SEQUENCE_DIAGRAM_KIND,
      version: SEQUENCE_DIAGRAM_VERSION,
      name: this.title || fallback || 'Untitled',
      ...(this.numbered && { numbered: true }),
      participants,
      ...(groups.length > 0 && { groups }),
      messages: written,
      ...(notes.length > 0 && { notes }),
    };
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
