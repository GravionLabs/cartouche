// A reader of our own for PlantUML class diagrams. It reads foreign text: every step goes forward, so
// that the time grows linearly with the input, and all it throws is a `DiagramFormatError` with a
// position. Nothing is loaded and nothing of the preprocessor is run.

import {
  DiagramFormatError,
  type Direction,
  type Imported,
  type Importer,
} from '@gravionlabs/cartouche-format';
import type { Cursor } from '@gravionlabs/cartouche-drawing/mermaid-source';
import {
  decodePlantUml,
  plantUmlDiagram,
  plantUmlTitle,
} from '@gravionlabs/cartouche-drawing/plantuml-source';
import { plantUmlKindOf, skinparamDepth, TITLE_ARROW } from '../plantuml-kind';
import type { ClassDiagram, RelationKind } from './model';
import { type Arrow, readArrow } from './plantuml-arrows';
import {
  DECLARATIONS,
  MAX_NESTING,
  MAX_NESTED_NAME,
  NAME,
  COLON_NAME,
  MEMBER,
  QUOTED,
  STEREOTYPE,
  SPOT,
  COLOR,
  LINK,
  TAG,
  QUALIFIER,
  CLASS_MARK,
  DIRECTION,
  NOTE_PLACE,
  ALIGNMENT,
  LEGEND,
  CONDITIONAL,
  KEYWORD,
} from './plantuml-patterns';
import { readMember } from './plantuml-member';
import { type Note, NOTES } from './plantuml-notes';
import { classDiagramOf, type Draft, type Link, type Namespace } from './plantuml-model';

export const PLANTUML_FILE_PATTERNS = ['*.puml', '*.plantuml'] as const;

/** PlantUML class diagrams as an importer of the kind. It reads the first of the files it gets. */
export const classDiagramPlantUmlImporter: Importer<ClassDiagram> = {
  id: 'plantuml',
  label: 'PlantUML',
  filePatterns: PLANTUML_FILE_PATTERNS,
  accepts: ([file]) => {
    try {
      return plantUmlKindOf(plantUmlDiagram(file?.content ?? '')).kind === 'class';
    } catch (error) {
      if (error instanceof DiagramFormatError) return false;
      throw error;
    }
  },
  import([file]) {
    if (!file) throw new DiagramFormatError('There is no file to read.');
    return readClassDiagramPlantUml(file.content, {
      name: file.name.replace(/\.[^.]*$/, ''),
    });
  },
};

/** A text with the line breaks that are written as `\n`. */
const broken = (raw: string): string => decodePlantUml(raw.replace(/\\n/g, '\n'));

/** A name as written: what statements call it by, and what is shown. */
interface Named {
  readonly key: string;
  readonly name: string;
  /** Of `a.b.C`, the packages `a` and `b`; absent for a name that is not qualified. */
  readonly within?: readonly string[];
}

/** The key of the class in the package, or outside of all. */
const pathOf = (around: Namespace | undefined, key: string): string =>
  around ? `${around.key}.${key}` : key;

class Reader {
  private next = 0;
  private title = '';
  private direction?: Direction;
  private readonly drafts: Draft[] = [];
  /** By the name a statement calls a class by; the first class of a name has it. */
  private readonly byName = new Map<string, Draft>();
  /** By the keys of its packages and its name, joined with dots. */
  private readonly byPath = new Map<string, Draft>();
  private readonly packages = new Map<string, Namespace>();
  /** The names statements call the packages by. */
  private readonly packageNames = new Set<string>();
  /** What each open `{` of a package or `together` puts classes into. */
  private readonly open: (Namespace | undefined)[] = [];
  private readonly links: Link[] = [];
  /** The names of notes that belong to no class. */
  private readonly noteNames = new Set<string>();
  /** What a note without `of` belongs to. */
  private lastClass?: Draft;
  private separator: '.' | '::' | 'none' = '.';
  private readonly found = new Set<Note>();

  constructor(
    private readonly lines: readonly Cursor[],
    private readonly last: Cursor,
  ) {}

  read(fallback: string): Imported<ClassDiagram> {
    for (let cursor = this.line(); cursor; cursor = this.line()) this.statement(cursor);
    if (this.open.length > 0) this.last.fail('The "}" of a package or "together" is missing', 0);
    return {
      model: classDiagramOf({
        name: this.title || fallback || 'Untitled',
        direction: this.direction,
        namespaces: this.packages.values(),
        drafts: this.drafts,
        links: this.links,
      }),
      notes: (Object.keys(NOTES) as Note[])
        .filter((note) => this.found.has(note))
        .map((note) => NOTES[note]),
    };
  }

  /** The next line that says something. */
  private line(): Cursor | undefined {
    while (this.next < this.lines.length) {
      const cursor = this.lines[this.next++]!;
      if (!cursor.done()) return cursor;
    }
    return undefined;
  }

  private end(cursor: Cursor): void {
    if (!cursor.done()) cursor.fail('Unexpected text');
  }

  /**
   * The word if it is here and neither an arrow nor a `:` follows it, which would make it the name of
   * a class.
   */
  private word(cursor: Cursor, word: string): boolean {
    const start = cursor.at;
    if (!cursor.keyword(word)) return false;
    const after = cursor.at;
    cursor.match(QUOTED);
    cursor.space();
    const named = cursor.text[cursor.at] === ':' || this.arrowAhead(cursor);
    cursor.at = named ? start : after;
    return !named;
  }

  /** An arrow, and not the start of a name such as `x.y` or `.Root`. */
  private arrowAhead(cursor: Cursor): boolean {
    const read = readArrow(cursor.text, cursor.at);
    if (!read) return false;
    const pattern = this.pattern();
    pattern.lastIndex = cursor.at;
    return !pattern.test(cursor.text) || pattern.lastIndex <= read.end;
  }

  private statement(cursor: Cursor): void {
    const start = cursor.at;
    KEYWORD.lastIndex = start;
    if (!KEYWORD.test(cursor.text)) return this.relation(cursor);
    if (cursor.text[start] === '!') return this.preprocessor(cursor);
    if (cursor.take('}')) {
      if (this.open.length === 0) cursor.fail('There is nothing for this "}" to close', start);
      this.open.pop();
      return this.end(cursor);
    }
    const direction = cursor.match(DIRECTION);
    if (direction) {
      this.direction = direction[1]!.startsWith('left') ? 'left-right' : 'top-bottom';
      return this.end(cursor);
    }
    if (cursor.take('<style>')) return this.style(cursor);
    TITLE_ARROW.lastIndex = start + 'title'.length;
    if (!TITLE_ARROW.test(cursor.text) && cursor.keyword('title')) {
      const title = cursor.rest();
      if (!title) cursor.fail('The title is written on the line of "title"', start);
      this.title = plantUmlTitle(title.replace(/\\n/g, '\n'));
      return;
    }
    if (this.command(cursor)) return;
    if (this.word(cursor, 'package') || this.word(cursor, 'namespace')) return this.package(cursor);
    if (this.word(cursor, 'together')) return this.together(cursor);
    if (this.word(cursor, 'note')) return this.note(cursor);
    if (cursor.match(CLASS_MARK)) this.found.add('visibility');
    for (const [keyword, stereotype] of DECLARATIONS) {
      if (!this.word(cursor, keyword)) continue;
      const abstract = keyword === 'abstract';
      if (abstract) cursor.keyword('class');
      return this.declaration(cursor, { abstract, ...(stereotype && { keyword: stereotype }) });
    }
    this.relation(cursor);
  }

  /** A statement that is not about a class: true when it was one. */
  private command(cursor: Cursor): boolean {
    const start = cursor.at;
    for (const [word, note] of [
      ['hide', 'hide'],
      ['show', 'show'],
      ['remove', 'remove'],
      ['restore', 'remove'],
      ['scale', 'scale'],
    ] as const) {
      if (!this.word(cursor, word)) continue;
      this.found.add(note);
      return true;
    }
    if (this.word(cursor, 'skinparam')) {
      this.skinparam(cursor);
    } else if (this.word(cursor, 'set')) {
      this.set(cursor, start);
    } else if (this.word(cursor, 'url')) {
      if (!cursor.keyword('of') && !cursor.keyword('for')) {
        cursor.fail('This statement is not read', start);
      }
      this.found.add('links');
    } else if (cursor.match(LEGEND)) {
      this.found.add('legends');
      this.skip('legend', start);
    } else if (this.word(cursor, 'caption')) {
      this.found.add('captions');
      if (cursor.done()) this.skip('caption', start);
    } else return this.header(cursor, start);
    return true;
  }

  /** `header` and `footer`, on one line or as a block: true when it was one. */
  private header(cursor: Cursor, start: number): boolean {
    cursor.match(ALIGNMENT);
    for (const word of ['header', 'footer']) {
      if (!this.word(cursor, word)) continue;
      this.found.add('headers');
      if (cursor.done()) this.skip(word, start);
      return true;
    }
    cursor.at = start;
    return false;
  }

  /** The lines up to `end <word>` or `end<word>`. */
  private skip(word: string, start: number): void {
    const opened = this.lines[this.next - 1]!;
    while (this.next < this.lines.length) {
      const text = this.lines[this.next++]!.text.trim();
      if (text === `end${word}` || text === `end ${word}`) return;
    }
    opened.fail(`The "end ${word}" is missing`, start);
  }

  /** `set separator`, which says what divides the names of packages in the name of a class. */
  private set(cursor: Cursor, start: number): void {
    const known = cursor.keyword('separator') || cursor.keyword('namespaceSeparator');
    const value = cursor.rest();
    if (!known || (value !== 'none' && value !== '.' && value !== '::')) {
      cursor.fail('This statement is not read', start);
    }
    this.separator = value;
  }

  private preprocessor(cursor: Cursor): void {
    const start = cursor.at;
    if (cursor.match(CONDITIONAL)) {
      cursor.fail(
        'Conditions, loops, functions and procedures are not read: their result is not known without running them',
        start,
      );
    }
    if (cursor.keyword('!theme')) this.found.add('themes');
    else if (cursor.match(/!include(?:url|sub|_once|_many)?(?![\p{L}\p{N}_])/uy)) {
      this.found.add('includes');
    } else if (cursor.keyword('!define')) this.found.add('defines');
    else if (cursor.keyword('!pragma')) this.found.add('pragmas');
    else cursor.fail('This statement of the preprocessor is not read', start);
  }

  private style(first: Cursor): void {
    this.found.add('styles');
    let cursor: Cursor | undefined = first;
    while (cursor && !cursor.rest().endsWith('</style>')) cursor = this.lines[this.next++];
    if (!cursor) this.last.fail('The "</style>" is missing', 0);
  }

  /** `skinparam name value`, or a block of them in braces. */
  private skinparam(first: Cursor): void {
    this.found.add('skinparam');
    let depth = skinparamDepth(first.rest());
    while (depth > 0) {
      const cursor = this.lines[this.next++];
      if (!cursor) this.last.fail('The "}" of "skinparam" is missing', 0);
      depth += skinparamDepth(cursor.rest());
    }
  }

  private package(cursor: Cursor): void {
    const named = this.named(cursor);
    const { stereotypes } = this.decorations(cursor);
    if (stereotypes.length > 0) this.found.add('packageStereotypes');
    if (!cursor.take('{')) cursor.fail('A "{" is expected');
    const { around, keys } = named.within
      ? this.scope([...named.within, named.key])
      : { around: this.open.at(-1), keys: [named.key] };
    const namespace = this.namespace(cursor, around, keys, named.name);
    this.packageNames.add(named.key);
    cursor.space();
    if (cursor.take('}')) return this.end(cursor);
    this.end(cursor);
    this.enter(cursor, namespace);
  }

  private together(cursor: Cursor): void {
    this.found.add('together');
    if (!cursor.take('{')) cursor.fail('A "{" is expected');
    cursor.space();
    if (cursor.take('}')) return this.end(cursor);
    this.end(cursor);
    this.enter(cursor, this.open.at(-1));
  }

  private enter(cursor: Cursor, namespace: Namespace | undefined): void {
    if (this.open.length >= MAX_NESTING) cursor.fail('Packages are nested too deeply');
    this.open.push(namespace);
  }

  /** The package of these keys inside one another, made where it is missing. */
  private namespace(
    cursor: Cursor,
    around: Namespace | undefined,
    keys: readonly string[],
    shown?: string,
  ): Namespace {
    let parent = around;
    for (const [index, key] of keys.entries()) {
      const depth = (parent?.depth ?? 0) + 1;
      if (depth > MAX_NESTING) cursor.fail('Packages are nested too deeply');
      if (parent && parent.key.length + key.length >= MAX_NESTED_NAME) {
        cursor.fail('The names of nested packages are too long');
      }
      const path = pathOf(parent, key);
      let namespace = this.packages.get(path);
      if (!namespace) {
        const name = index === keys.length - 1 ? (shown ?? key) : key;
        namespace = { key: path, name, ...(parent && { parent }), depth };
        this.packages.set(path, namespace);
      }
      parent = namespace;
    }
    return parent!;
  }

  /** A name, with its generic parameters; `name`, `"Shown"`, and either of them `as` the other. */
  private named(cursor: Cursor): Named {
    const part = () => {
      const at = cursor.at;
      const quoted = cursor.match(QUOTED);
      if (quoted) return { at, quoted: true, raw: quoted[1]!, generic: '' };
      const name = cursor.match(this.pattern())?.[0];
      if (name === undefined) cursor.fail('A name is expected', at);
      return { at, quoted: false, raw: name, generic: this.generic(cursor) };
    };
    const first = part();
    cursor.space();
    let second: ReturnType<typeof part> | undefined;
    if (cursor.keyword('as')) {
      second = part();
      cursor.space();
    }
    // Of two names the quoted one is shown; else the first.
    const [shown, key] = !second
      ? [first, first]
      : second.quoted && !first.quoted
        ? [second, first]
        : [first, second];
    const generic = decodePlantUml(first.generic || (second?.generic ?? ''));
    // Ids are made of the key, so that one must say something.
    const called = decodePlantUml(key.raw) || cursor.fail('A name is expected', key.at);
    const qualified = key.quoted ? { key: called } : this.qualified(cursor, called);
    const name = shown === key ? qualified.key : broken(shown.raw);
    return { ...qualified, name: `${name}${generic}` || qualified.key };
  }

  private pattern(): RegExp {
    return this.separator === '::' ? COLON_NAME : NAME;
  }

  /** `a.b.C` into its packages and its own name. */
  private qualified(cursor: Cursor, name: string): { key: string; within?: readonly string[] } {
    if (this.separator === 'none' || !name.includes(this.separator)) return { key: name };
    if (name.length > MAX_NESTED_NAME) cursor.fail('The names of nested packages are too long');
    const within = name.split(this.separator);
    const key = within.pop()!;
    return { key, within };
  }

  /** `<…>` right after a name, with what is nested in it. */
  private generic(cursor: Cursor): string {
    const { text, at } = cursor;
    if (text[at] !== '<' || '<|-.'.includes(text[at + 1] ?? '<')) return '';
    let depth = 0;
    for (let end = at; end < text.length; end++) {
      if (text[end] === '<') depth++;
      else if (text[end] === '>' && --depth === 0) {
        cursor.at = end + 1;
        return text.slice(at, end + 1);
      }
    }
    return cursor.fail('The ">" of the generic parameters is missing');
  }

  /** What may follow the name of a class or package, or a relation, and is mostly left out. */
  private decorations(cursor: Cursor): { stereotypes: string[] } {
    const stereotypes: string[] = [];
    while (true) {
      cursor.space();
      const start = cursor.at;
      if (cursor.match(LINK)) this.found.add('links');
      else if (cursor.match(TAG)) this.found.add('tags');
      else if (cursor.match(COLOR)) this.found.add('colors');
      else if (cursor.text.startsWith('<<', start)) {
        const found = cursor.match(STEREOTYPE);
        if (!found) cursor.fail('A stereotype is written as <<name>>', start);
        let raw = found[1]!;
        const spot = SPOT.exec(raw);
        if (spot) {
          this.found.add('styles');
          raw = raw.slice(spot[0].length);
        }
        const stereotype = decodePlantUml(raw);
        if (stereotype) stereotypes.push(stereotype);
      } else return { stereotypes };
    }
  }

  private declaration(
    cursor: Cursor,
    { abstract, keyword }: { abstract: boolean; keyword?: string },
  ): void {
    const named = this.named(cursor);
    const draft = this.declare(cursor, named);
    if (abstract) draft.abstract = true;
    if (keyword) draft.keyword = keyword;
    while (true) {
      for (const stereotype of this.decorations(cursor).stereotypes) {
        if (draft.stereotype === undefined) draft.stereotype = stereotype;
        else if (draft.stereotype !== stereotype) this.found.add('stereotypes');
      }
      const kind = cursor.keyword('extends')
        ? 'inheritance'
        : cursor.keyword('implements')
          ? 'realization'
          : undefined;
      if (!kind) break;
      this.parents(cursor, draft, kind);
    }
    if (!cursor.take('{')) return this.end(cursor);
    cursor.space();
    if (cursor.take('}')) return this.end(cursor);
    this.end(cursor);
    this.body(draft);
  }

  /** The names after `extends` or `implements`. */
  private parents(cursor: Cursor, child: Draft, kind: RelationKind): void {
    do {
      cursor.space();
      const named = this.named(cursor);
      const known = this.drafts.length;
      const parent = this.reference(cursor, named);
      // What is implemented, and what an interface extends, is an interface unless said otherwise.
      if (this.drafts.length > known && (kind === 'realization' || child.keyword === 'interface')) {
        parent.keyword = 'interface';
      }
      this.links.push({
        kind,
        from: child,
        to: parent,
        label: '',
        multiplicity: { from: '', to: '' },
      });
      cursor.space();
    } while (cursor.take(','));
  }

  /** The members up to the `}`, one on each line. */
  private body(draft: Draft): void {
    while (true) {
      const cursor = this.line();
      if (!cursor) this.last.fail('The "}" of a class is missing', 0);
      if (cursor.take('}')) return this.end(cursor);
      if (cursor.text[cursor.at] === '!') this.preprocessor(cursor);
      else this.member(draft, cursor);
    }
  }

  private member(draft: Draft, cursor: Cursor): void {
    if (!readMember(draft, cursor)) this.found.add('separators');
  }

  /**
   * `note <place> of <class>`, `note <place>` of the last class, and the notes that are left out: on a
   * link and with a name of their own. The text follows a `:` or stands on lines up to `end note`.
   */
  private note(cursor: Cursor): void {
    const start = cursor.at;
    const unknown = (): never => cursor.fail('This note is not read', start);
    const placed = cursor.match(NOTE_PLACE) !== null;
    cursor.space();
    let draft: Draft | undefined;
    if (placed && cursor.keyword('of')) {
      const of = this.named(cursor);
      cursor.match(MEMBER);
      // A note of a package is left out.
      if (!this.isPackage(of)) draft = this.reference(cursor, of);
    } else if (cursor.keyword('on')) {
      if (!cursor.keyword('link')) unknown();
    } else if (placed) {
      draft = this.lastClass;
    } else {
      const quoted = cursor.match(QUOTED);
      cursor.space();
      if (!cursor.keyword('as')) unknown();
      const name = cursor.match(NAME)?.[0] ?? unknown();
      this.noteNames.add(name);
      this.lastClass = undefined;
      if (quoted) {
        this.decorations(cursor);
        this.found.add('notes');
        return this.end(cursor);
      }
    }
    this.decorations(cursor);
    let text: string;
    if (cursor.take(':')) text = broken(cursor.rest());
    else {
      this.end(cursor);
      text = this.noteBlock(start);
    }
    if (!draft) this.found.add('notes');
    else if (text) draft.notes.push(text);
  }

  private noteBlock(start: number): string {
    const opened = this.lines[this.next - 1]!;
    const text: string[] = [];
    while (this.next < this.lines.length) {
      const line = this.lines[this.next++]!.text.trim();
      if (line === 'end note' || line === 'endnote') return broken(text.join('\n'));
      text.push(line);
    }
    return opened.fail('The "end note" is missing', start);
  }

  private add(key: string, name: string, around: Namespace | undefined): Draft {
    const draft: Draft = {
      key,
      name,
      declared: false,
      ...(around && { package: around }),
      attributes: [],
      methods: [],
      notes: [],
      bare: new Set(),
    };
    this.drafts.push(draft);
    this.byPath.set(pathOf(around, key), draft);
    if (!this.byName.has(key)) this.byName.set(key, draft);
    this.lastClass = draft;
    return draft;
  }

  /**
   * Where the parts of a qualified name start, as PlantUML does it: outside of all packages with a
   * leading separator or a first part that is there already, else in the package around it.
   */
  private scope(parts: readonly string[]): { around?: Namespace; keys: string[] } {
    const keys = parts.filter((part) => part !== '');
    const first = keys[0] ?? '';
    const rooted = parts[0] === '' || this.packages.has(first) || this.byPath.has(first);
    return { around: rooted ? undefined : this.open.at(-1), keys };
  }

  /** The class of a qualified name, in the packages it says. */
  private qualifiedClass(cursor: Cursor, { key, name, within }: Named): Draft {
    const { around, keys } = this.scope([...within!, key]);
    const found = this.byPath.get(pathOf(around, keys.join('.')));
    if (found) return found;
    keys.pop();
    return this.add(key, name, keys.length > 0 ? this.namespace(cursor, around, keys) : around);
  }

  /** The class of a statement of its own, which is in the package around it. */
  private declare(cursor: Cursor, named: Named): Draft {
    const { key, name, within } = named;
    const around = this.open.at(-1);
    let draft = within ? this.qualifiedClass(cursor, named) : this.byPath.get(pathOf(around, key));
    if (!draft) {
      const mentioned = this.byName.get(key);
      if (mentioned && !mentioned.declared) {
        draft = mentioned;
        if (around) draft.package = around;
        this.byPath.set(pathOf(around, key), draft);
      } else draft = this.add(key, name, around);
    }
    // What a mention made of it gives way to the declaration.
    if (!draft.declared) delete draft.keyword;
    draft.declared = true;
    draft.name = name;
    this.lastClass = draft;
    return draft;
  }

  /** The class a relation or note means: of the packages around it first, else any of this name. */
  private reference(cursor: Cursor, named: Named): Draft {
    if (named.within) return this.qualifiedClass(cursor, named);
    const { key, name } = named;
    for (let at = this.open.length - 1; at >= 0; at--) {
      const around = this.open[at];
      const found = around && this.byPath.get(pathOf(around, key));
      if (found) return found;
    }
    return this.byPath.get(key) ?? this.byName.get(key) ?? this.add(key, name, this.open.at(-1));
  }

  /** The class at one end of a relation, without the member it starts or ends at. */
  private relationEnd(cursor: Cursor, unknown: () => never): Named {
    const at = cursor.at;
    const quoted = cursor.match(QUOTED);
    let named: Named;
    if (quoted) {
      const key = decodePlantUml(quoted[1]!) || cursor.fail('A name is expected', at);
      named = { key, name: broken(quoted[1]!) || key };
    } else {
      const raw = cursor.match(this.pattern())?.[0] ?? unknown();
      const generic = decodePlantUml(this.generic(cursor));
      const qualified = this.qualified(cursor, decodePlantUml(raw));
      named = { ...qualified, name: qualified.key + generic };
    }
    if (this.separator !== '::') cursor.match(MEMBER);
    return named;
  }

  /** The two classes of `(A, B)`, the ends of an association class; nothing when none is here. */
  private pair(cursor: Cursor, unknown: () => never): Named[] | undefined {
    if (!cursor.take('(')) return undefined;
    const ends: Named[] = [];
    for (const after of [',', ')']) {
      cursor.space();
      ends.push(this.relationEnd(cursor, unknown));
      cursor.space();
      if (!cursor.take(after)) unknown();
    }
    return ends;
  }

  /** A name that is of a package and of no class. */
  private isPackage({ key, within }: Named): boolean {
    const { around, keys } = within ? this.scope([...within, key]) : { keys: [key] };
    const path = pathOf(around, keys.join('.'));
    if (this.byName.has(key) || this.byPath.has(path)) return false;
    return this.packages.has(path) || (!within && this.packageNames.has(key));
  }

  /** A relation, or `Class : member`. */
  private relation(cursor: Cursor): void {
    const start = cursor.at;
    const unknown = (): never => cursor.fail('This statement is not read', start);
    const leftPair = this.pair(cursor, unknown);
    const left = leftPair ? undefined : this.relationEnd(cursor, unknown);
    cursor.space();
    if (left && cursor.take(':')) {
      cursor.space();
      return this.member(this.reference(cursor, left), cursor);
    }
    if (cursor.match(QUALIFIER)) this.found.add('qualifiers');
    cursor.space();
    const fromMultiplicity = cursor.match(QUOTED)?.[1] ?? '';
    cursor.space();
    const read = readArrow(cursor.text, cursor.at) ?? unknown();
    cursor.at = read.end;
    const { arrow } = read;
    cursor.space();
    if (cursor.match(QUALIFIER)) this.found.add('qualifiers');
    cursor.space();
    // A quoted text is a multiplicity if a name follows it, else it is the name.
    const before = cursor.at;
    let toMultiplicity = cursor.match(QUOTED)?.[1] ?? '';
    cursor.space();
    if (cursor.done() || ':#['.includes(cursor.text[cursor.at]!)) {
      cursor.at = before;
      toMultiplicity = '';
    }
    const rightPair = this.pair(cursor, unknown);
    const right = rightPair ? undefined : this.relationEnd(cursor, unknown);
    if (this.decorations(cursor).stereotypes.length > 0) this.found.add('packageStereotypes');
    let label = '';
    if (cursor.take(':')) label = broken(cursor.rest());
    this.end(cursor);
    this.link(cursor, {
      start,
      arrow,
      left: leftPair ?? [left!],
      right: rightPair ?? [right!],
      label,
      multiplicity: { from: broken(fromMultiplicity), to: broken(toMultiplicity) },
    });
  }

  /** The relation of a statement, or the classes of one that is left out. */
  private link(
    cursor: Cursor,
    {
      start,
      arrow,
      left,
      right,
      label,
      multiplicity,
    }: {
      start: number;
      arrow: Arrow;
      left: readonly Named[];
      right: readonly Named[];
      label: string;
      multiplicity: { from: string; to: string };
    },
  ): void {
    if ([...left, ...right].some((end) => this.isPackage(end))) {
      cursor.fail('Relations of a package are not read', start);
    }
    // A note with a name is no class.
    const isNote = ({ key }: Named) => this.noteNames.has(key) && !this.byName.has(key);
    const classes = (ends: readonly Named[]) =>
      ends.filter((end) => !isNote(end)).map((end) => this.reference(cursor, end));
    // The lollipop is no class either.
    const [first, second] = [
      arrow.lollipop === 'left' ? [] : classes(left),
      arrow.lollipop === 'right' ? [] : classes(right),
    ];
    if (arrow.lollipop) return void this.found.add('lollipops');
    if ([...left, ...right].some(isNote)) return void this.found.add('notes');
    if (left.length > 1 || right.length > 1) return void this.found.add('associationClasses');
    if (arrow.hidden) return void this.found.add('hidden');
    if (arrow.styled) this.found.add('colors');
    if (arrow.plain) this.found.add('plainEnds');
    if (arrow.dashed) this.found.add('dashed');
    if (arrow.twoWay) this.found.add('twoWay');
    const { kind, reversed, navigable } = arrow;
    this.links.push({
      kind,
      ...(navigable && { navigable }),
      from: (reversed ? second : first)[0]!,
      to: (reversed ? first : second)[0]!,
      label,
      multiplicity: reversed ? { from: multiplicity.to, to: multiplicity.from } : multiplicity,
    });
  }
}

/**
 * A class diagram from PlantUML text. `name` is the name of the diagram when the text has no title.
 * The notes say what Cartouche has no place for, once per kind of thing.
 *
 * @throws DiagramFormatError with the line and column in `range`
 */
export function readClassDiagramPlantUml(
  text: string,
  { name = '' }: { readonly name?: string } = {},
): Imported<ClassDiagram> {
  const diagram = plantUmlDiagram(text);
  const { kind, line } = plantUmlKindOf(diagram);
  if (line && kind !== 'class') {
    const column = 1;
    throw new DiagramFormatError(
      `This is not a class diagram, and of PlantUML only class and sequence diagrams are read; "${line.text}" says so`,
      [],
      { line: line.number, column, endLine: line.number, endColumn: column + 1 },
    );
  }
  return new Reader(diagram.body, diagram.end).read(name);
}
