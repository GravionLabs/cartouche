// A reader of our own for PlantUML class diagrams. It reads foreign text: every step goes forward, so
// that the time grows linearly with the input, and all it throws is a `DiagramFormatError` with a
// position. Nothing is loaded and nothing of the preprocessor is run.

import {
  DiagramFormatError,
  type Direction,
  type Imported,
  type Importer,
} from '@gravionlabs/cartouche-format';
import { type Cursor, ids } from '@gravionlabs/cartouche-drawing/mermaid-source';
import {
  decodePlantUml,
  plantUmlDiagram,
  plantUmlTitle,
} from '@gravionlabs/cartouche-drawing/plantuml-source';
import { plantUmlKindOf, skinparamDepth, TITLE_ARROW } from '../plantuml-kind';
import {
  type Attribute,
  CLASS_DIAGRAM_KIND,
  CLASS_DIAGRAM_VERSION,
  type ClassDiagram,
  ENUMERATION_STEREOTYPES,
  type Method,
  type Navigability,
  type RelationKind,
  type Visibility,
  VISIBILITIES,
} from './model';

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

/** What is left out, in the order the notes are given. */
const NOTES = {
  skinparam: 'Skin parameters are left out.',
  hide: 'The "hide" commands are left out.',
  show: 'The "show" commands are left out.',
  styles: 'Styles are left out.',
  themes: 'Themes are left out.',
  includes: 'Includes are left out; nothing is loaded.',
  defines: 'Definitions of the preprocessor are left out.',
  stereotypes: 'Only the first stereotype of a class is kept.',
} as const;
type Note = keyof typeof NOTES;

/** The keywords that declare a class, with the stereotype a text without one gets. */
const DECLARATIONS: readonly (readonly [string, string?])[] = [
  ['class'],
  ['abstract'],
  ['interface', 'interface'],
  ['enum', 'enumeration'],
  ['annotation', 'annotation'],
];

interface Meaning {
  readonly kind: RelationKind;
  /** The relation goes from the right class to the left one. */
  readonly reversed?: boolean;
  readonly navigable?: Navigability;
}

/** The arrows that are read: a head, `-` or `.` for a line of any length, and a tail. */
const ARROWS: Readonly<Record<string, Meaning>> = {
  '-': { kind: 'association' },
  '->': { kind: 'association', navigable: 'to' },
  '<-': { kind: 'association', navigable: 'from' },
  '<->': { kind: 'association', navigable: 'both' },
  '.>': { kind: 'dependency' },
  '<.': { kind: 'dependency', reversed: true },
  '-|>': { kind: 'inheritance' },
  '<|-': { kind: 'inheritance', reversed: true },
  '.|>': { kind: 'realization' },
  '<|.': { kind: 'realization', reversed: true },
  'o-': { kind: 'aggregation' },
  '-o': { kind: 'aggregation', reversed: true },
  '*-': { kind: 'composition' },
  '-*': { kind: 'composition', reversed: true },
};

/** Deeper packages would make keys that grow with the square of the input. */
const MAX_NESTING = 20;
const MAX_NESTED_NAME = 1000;

// All patterns are sticky and cannot backtrack: each character fits one branch only.
const NAME = /(?:[\p{L}\p{M}\p{N}_]|\.(?=[\p{L}\p{N}_]))+/uy;
const QUOTED = /"([^"]*)"/y;
const ARROW = /(<\||<|o(?=[-.])|\*)?(-+|\.+)(\|>|>|o(?![\p{L}\p{N}_])|\*)?/uy;
/** A code stands for a character and ends no stereotype. */
const STEREOTYPE = /<<((?:<U\+[0-9A-Fa-f]{4,6}>|[^<>])*)>>/y;
/** The spot of a stereotype, `(C,#FF0000)`, which is a style. */
const SPOT = /^\s*\([^()]*\)/;
const MODIFIER = /\{(static|abstract|field|method)\}[ \t]*/y;
const DIRECTION = /(left[ \t]+to[ \t]+right|top[ \t]+to[ \t]+bottom)[ \t]+direction(?![^ \t])/y;
const NOTE_PLACE = /(?:left|right|top|bottom)[ \t]+of(?![\p{L}\p{N}_])/uy;
const CONDITIONAL =
  /!(?:if|ifdef|ifndef|else|elseif|endif|while|endwhile|foreach|endfor|function|endfunction|procedure|endprocedure|unquoted|final|return)(?![\p{L}\p{N}_])/uy;

interface Namespace {
  /** The keys of the packages around it and its own, joined with dots. */
  readonly key: string;
  name: string;
  readonly parent?: Namespace;
  readonly depth: number;
}

interface Draft {
  /** What ids are made of. */
  readonly key: string;
  name: string;
  package?: Namespace;
  /** It has a statement of its own, not only a mention. */
  declared: boolean;
  keyword?: string;
  stereotype?: string;
  abstract?: boolean;
  readonly attributes: Attribute[];
  readonly methods: Method[];
  readonly notes: string[];
  /** The members that are only a name: the values of an enumeration. */
  readonly bare: Set<Attribute>;
}

interface Link extends Omit<Meaning, 'reversed'> {
  readonly from: Draft;
  readonly to: Draft;
  readonly label: string;
  readonly multiplicity: { readonly from: string; readonly to: string };
}

/** A name as written: what statements call it by, and what is shown. */
interface Named {
  readonly key: string;
  readonly name: string;
}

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
  private readonly open: Namespace[] = [];
  private readonly links: Link[] = [];
  private readonly found = new Set<Note>();

  constructor(
    private readonly lines: readonly Cursor[],
    private readonly last: Cursor,
  ) {}

  read(fallback: string): Imported<ClassDiagram> {
    for (let cursor = this.line(); cursor; cursor = this.line()) this.statement(cursor);
    if (this.open.length > 0) this.last.fail('The "}" of a package is missing', 0);
    return {
      model: this.model(fallback),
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

  /** The word if it is here and no arrow follows it, which would make it the name of a class. */
  private word(cursor: Cursor, word: string): boolean {
    const start = cursor.at;
    if (!cursor.keyword(word)) return false;
    const after = cursor.at;
    cursor.match(QUOTED);
    cursor.space();
    const arrow = cursor.match(ARROW);
    cursor.at = arrow ? start : after;
    return !arrow;
  }

  private statement(cursor: Cursor): void {
    const start = cursor.at;
    if (cursor.text[start] === '!') return this.preprocessor(cursor);
    if (cursor.take('}')) {
      if (!this.open.pop()) cursor.fail('There is nothing for this "}" to close', start);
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
      this.title = plantUmlTitle(title);
      return;
    }
    if (this.word(cursor, 'skinparam')) return this.skinparam(cursor);
    if (this.word(cursor, 'hide')) return void this.found.add('hide');
    if (this.word(cursor, 'show')) return void this.found.add('show');
    if (this.word(cursor, 'package') || this.word(cursor, 'namespace')) return this.package(cursor);
    if (this.word(cursor, 'note')) return this.note(cursor);
    for (const [keyword, stereotype] of DECLARATIONS) {
      if (!this.word(cursor, keyword)) continue;
      const abstract = keyword === 'abstract';
      if (abstract) cursor.keyword('class');
      return this.declaration(cursor, { abstract, ...(stereotype && { keyword: stereotype }) });
    }
    this.relation(cursor);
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
    const { key, name } = this.named(cursor);
    if (!cursor.take('{')) cursor.fail('A "{" is expected');
    const parent = this.open.at(-1);
    const depth = (parent?.depth ?? 0) + 1;
    if (depth > MAX_NESTING) cursor.fail('Packages are nested too deeply');
    if (parent && parent.key.length + key.length >= MAX_NESTED_NAME) {
      cursor.fail('The names of nested packages are too long');
    }
    const path = parent ? `${parent.key}.${key}` : key;
    let namespace = this.packages.get(path);
    if (!namespace) {
      namespace = { key: path, name, ...(parent && { parent }), depth };
      this.packages.set(path, namespace);
      this.packageNames.add(key);
    }
    cursor.space();
    if (cursor.take('}')) return this.end(cursor);
    this.end(cursor);
    this.open.push(namespace);
  }

  /** A name, with its generic parameters; `name`, `"Shown"`, and either of them `as` the other. */
  private named(cursor: Cursor): Named {
    const part = () => {
      const at = cursor.at;
      const quoted = cursor.match(QUOTED);
      if (quoted) return { at, quoted: true, raw: quoted[1]!, generic: '' };
      const name = cursor.match(NAME)?.[0];
      if (name === undefined) cursor.fail('A name is expected');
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
    const name =
      decodePlantUml(shown.raw) + decodePlantUml(first.generic || (second?.generic ?? ''));
    // Ids are made of the key, so that one must say something.
    const called = decodePlantUml(key.raw) || cursor.fail('A name is expected', key.at);
    return { key: called, name: name || called };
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

  private declaration(
    cursor: Cursor,
    { abstract, keyword }: { abstract: boolean; keyword?: string },
  ): void {
    const named = this.named(cursor);
    const draft = this.declare(named);
    if (abstract) draft.abstract = true;
    if (keyword) draft.keyword = keyword;
    while (cursor.text.startsWith('<<', cursor.at)) {
      const start = cursor.at;
      const found = cursor.match(STEREOTYPE);
      if (!found) cursor.fail('A stereotype is written as <<name>>', start);
      let raw = found[1]!;
      const spot = SPOT.exec(raw);
      if (spot) {
        this.found.add('styles');
        raw = raw.slice(spot[0].length);
      }
      const stereotype = decodePlantUml(raw);
      if (stereotype) {
        if (draft.stereotype === undefined) draft.stereotype = stereotype;
        else if (draft.stereotype !== stereotype) this.found.add('stereotypes');
      }
      cursor.space();
    }
    if (!cursor.take('{')) return this.end(cursor);
    cursor.space();
    if (cursor.take('}')) return this.end(cursor);
    this.end(cursor);
    this.body(draft);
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
    const start = cursor.at;
    if (/^(?:--|\.\.|==|__)/.test(cursor.text.slice(start, start + 2))) {
      cursor.fail('Separators within a class are not read', start);
    }
    const marks = new Set<string>();
    let visibility: Visibility | undefined;
    while (true) {
      const mark = cursor.match(MODIFIER)?.[1];
      if (mark) marks.add(mark);
      else {
        const sign = visibility ? undefined : VISIBILITIES.find((v) => cursor.take(v));
        if (!sign) break;
        visibility = sign;
        cursor.space();
      }
    }
    if (cursor.text[cursor.at] === '{') cursor.fail('This mark of a member is not read');
    const rest = cursor.rest();
    const open = rest.indexOf('(');
    const flags = {
      visibility: visibility ?? '+',
      ...(marks.has('static') && { static: true }),
    };
    if (marks.has('method') || (!marks.has('field') && open >= 0)) {
      let name = rest;
      let params = '';
      let returns = '';
      if (open >= 0) {
        const close = closing(rest, open);
        if (close === undefined) cursor.fail('The ")" of the parameters is missing', start);
        name = rest.slice(0, open);
        params = rest.slice(open + 1, close);
        returns = rest.slice(close + 1).trim();
      } else if (rest.includes(':')) {
        name = rest.slice(0, rest.indexOf(':'));
        returns = rest.slice(rest.indexOf(':'));
      }
      if (returns.startsWith(':')) returns = returns.slice(1);
      draft.methods.push({
        ...flags,
        ...(marks.has('abstract') && { abstract: true }),
        name: decodePlantUml(name) || cursor.fail('The member has no name', start),
        params: decodePlantUml(params),
        returns: decodePlantUml(returns),
      });
      return;
    }
    const colon = rest.indexOf(':');
    const attribute = {
      ...flags,
      name:
        decodePlantUml(colon < 0 ? rest : rest.slice(0, colon)) ||
        cursor.fail('The member has no name', start),
      type: colon < 0 ? '' : decodePlantUml(rest.slice(colon + 1)),
    };
    if (!visibility && colon < 0 && !marks.has('static') && !marks.has('abstract')) {
      draft.bare.add(attribute);
    }
    draft.attributes.push(attribute);
  }

  /** `note <place> of <class> : text`. */
  private note(cursor: Cursor): void {
    const start = cursor.at;
    if (!cursor.match(NOTE_PLACE)) cursor.fail('Only notes of a class on one line are read', start);
    cursor.space();
    const draft = this.reference(this.named(cursor));
    if (!cursor.take(':')) cursor.fail('Only notes of a class on one line are read', start);
    const text = decodePlantUml(cursor.rest().replace(/\\n/g, '\n'));
    if (text) draft.notes.push(text);
  }

  private path(key: string): string {
    const around = this.open.at(-1);
    return around ? `${around.key}.${key}` : key;
  }

  private add(key: string, name: string): Draft {
    const draft: Draft = {
      key,
      name,
      declared: false,
      ...(this.open.length > 0 && { package: this.open.at(-1)! }),
      attributes: [],
      methods: [],
      notes: [],
      bare: new Set(),
    };
    this.drafts.push(draft);
    this.byPath.set(this.path(key), draft);
    if (!this.byName.has(key)) this.byName.set(key, draft);
    return draft;
  }

  /** The class of a statement of its own, which is in the package around it. */
  private declare({ key, name }: Named): Draft {
    let draft = this.byPath.get(this.path(key));
    if (!draft) {
      const mentioned = this.byName.get(key);
      if (mentioned && !mentioned.declared) {
        draft = mentioned;
        const around = this.open.at(-1);
        if (around) draft.package = around;
        this.byPath.set(this.path(key), draft);
      } else draft = this.add(key, name);
    }
    draft.declared = true;
    draft.name = name;
    return draft;
  }

  /** The class a relation or note means: of the packages around it first, else any of this name. */
  private reference({ key, name }: Named): Draft {
    for (let at = this.open.length - 1; at >= 0; at--) {
      const found = this.byPath.get(`${this.open[at]!.key}.${key}`);
      if (found) return found;
    }
    return this.byPath.get(key) ?? this.byName.get(key) ?? this.add(key, name);
  }

  private relation(cursor: Cursor): void {
    const start = cursor.at;
    const unknown = (): never => cursor.fail('This statement is not read', start);
    const end = (): Named & { generic?: string } => {
      const at = cursor.at;
      const quoted = cursor.match(QUOTED);
      if (quoted) {
        const name = decodePlantUml(quoted[1]!) || cursor.fail('A name is expected', at);
        return { key: name, name };
      }
      const name = cursor.match(NAME)?.[0] ?? unknown();
      const generic = decodePlantUml(this.generic(cursor));
      return { key: decodePlantUml(name), name: decodePlantUml(name) + generic };
    };
    const left = end();
    cursor.space();
    const fromMultiplicity = cursor.match(QUOTED)?.[1] ?? '';
    cursor.space();
    const arrow = cursor.match(ARROW) ?? unknown();
    const [, head = '', line = '', tail = ''] = arrow;
    const shape = `${head}${line[0]!}${tail}`;
    const meaning = Object.hasOwn(ARROWS, shape) ? ARROWS[shape]! : unknown();
    cursor.space();
    // A quoted text is a multiplicity if a name follows it, else it is the name.
    const before = cursor.at;
    let toMultiplicity = cursor.match(QUOTED)?.[1] ?? '';
    cursor.space();
    if (cursor.done() || cursor.text[cursor.at] === ':') {
      cursor.at = before;
      toMultiplicity = '';
    }
    const right = end();
    cursor.space();
    let label = '';
    if (cursor.take(':')) label = decodePlantUml(cursor.rest().replace(/\\n/g, '\n'));
    this.end(cursor);
    for (const { key } of [left, right]) {
      if ((this.packageNames.has(key) || this.packages.has(key)) && !this.byName.has(key)) {
        cursor.fail('Relations of a package are not read', start);
      }
    }
    const { kind, reversed, navigable } = meaning;
    const [first, second] = [this.reference(left), this.reference(right)];
    const [a, b] = [decodePlantUml(fromMultiplicity), decodePlantUml(toMultiplicity)];
    this.links.push({
      kind,
      ...(navigable && { navigable }),
      from: reversed ? second : first,
      to: reversed ? first : second,
      label,
      multiplicity: reversed ? { from: b, to: a } : { from: a, to: b },
    });
  }

  private model(fallback: string): ClassDiagram {
    const id = ids();
    const packageIds = new Map<Namespace, string>();
    const packages = [...this.packages.values()].map((namespace) => {
      // A package is made after the one it lies in, so that one has its id already.
      const result = {
        id: id(namespace.key),
        name: namespace.name,
        ...(namespace.parent && { parent: packageIds.get(namespace.parent)! }),
      };
      packageIds.set(namespace, result.id);
      return result;
    });
    const classIds = new Map<Draft, string>();
    const classes = this.drafts.map((draft) => {
      const own = id(draft.key);
      classIds.set(draft, own);
      const stereotype = draft.stereotype ?? draft.keyword;
      const enumeration =
        draft.keyword === 'enumeration' ||
        ENUMERATION_STEREOTYPES.includes(stereotype?.toLowerCase() ?? '');
      const isValue = (attribute: Attribute) => enumeration && draft.bare.has(attribute);
      const values = draft.attributes.filter(isValue).map(({ name }) => name);
      return {
        id: own,
        name: draft.name,
        ...(draft.package && { package: packageIds.get(draft.package)! }),
        ...(stereotype !== undefined && { stereotype }),
        ...(draft.abstract && { abstract: true }),
        ...(values.length > 0 && { values }),
        attributes: draft.attributes.filter((attribute) => !isValue(attribute)),
        methods: draft.methods,
        ...(draft.notes.length > 0 && { notes: draft.notes }),
      };
    });
    const relations = this.links.map(({ kind, from, to, navigable, label, multiplicity }) => {
      const ends = {
        ...(multiplicity.from && { from: multiplicity.from }),
        ...(multiplicity.to && { to: multiplicity.to }),
      };
      return {
        id: id(`${classIds.get(from)!}-${classIds.get(to)!}`),
        kind,
        from: classIds.get(from)!,
        to: classIds.get(to)!,
        ...(navigable && { navigable }),
        ...(label && { label }),
        ...(Object.keys(ends).length > 0 && { multiplicity: ends }),
      };
    });
    return {
      kind: CLASS_DIAGRAM_KIND,
      version: CLASS_DIAGRAM_VERSION,
      name: this.title || fallback || 'Untitled',
      ...(this.direction && { direction: this.direction }),
      packages,
      classes,
      relations,
    };
  }
}

/** Where the `(` at `open` is closed. */
function closing(text: string, open: number): number | undefined {
  let depth = 0;
  for (let at = open; at < text.length; at++) {
    if (text[at] === '(') depth++;
    else if (text[at] === ')' && --depth === 0) return at;
  }
  return undefined;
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
