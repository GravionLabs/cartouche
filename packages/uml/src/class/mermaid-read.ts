// A reader of our own for Mermaid's `classDiagram`; the package `mermaid` is for tests only. It reads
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
import { describeClassDiagram } from './describe';
import {
  type Attribute,
  CLASS_DIAGRAM_KIND,
  CLASS_DIAGRAM_VERSION,
  type ClassDiagram,
  ENUMERATION_STEREOTYPES,
  type Method,
  type Navigability,
  type RelationKind,
  VISIBILITIES,
  type Visibility,
} from './model';

export const MERMAID_FILE_PATTERNS = ['*.mmd', '*.mermaid'] as const;

/** Mermaid class diagrams as an importer of the kind. It reads the first of the files it gets. */
export const classDiagramMermaidImporter: Importer<ClassDiagram> = {
  id: 'mermaid',
  label: 'Mermaid',
  filePatterns: MERMAID_FILE_PATTERNS,
  accepts: ([file]) => /^classDiagram(-v2)?$/.test(mermaidKeyword(file?.content ?? '')),
  import([file]) {
    if (!file) throw new DiagramFormatError('There is no file to read.');
    return readClassDiagramMermaid(file.content, {
      name: file.name.replace(/\.[^.]*$/, ''),
    });
  },
};

/** What is left out or read as something else, in the order the notes are given. */
const NOTES = {
  styles: 'Styles are left out.',
  links: 'Links are left out.',
  callbacks: 'Callbacks are left out.',
  settings: 'Settings of Mermaid are left out.',
  notes: 'Notes that belong to no class are left out.',
  abstractAttributes: 'The abstract marks (*) of attributes are left out.',
  stereotypes: 'Only the first stereotype of a class is kept.',
  twoWay: 'Arrows with two ends keep only one of them.',
  dashed: 'Dashed lines without an arrow are read as dependencies.',
  dotted: 'Dashed diamonds are read as solid aggregations and compositions.',
  lollipops: 'Lollipop interfaces are left out.',
} as const;
type Note = keyof typeof NOTES;

const DIRECTIONS: Record<string, Direction> = {
  TB: 'top-bottom',
  TD: 'top-bottom',
  BT: 'bottom-top',
  LR: 'left-right',
  RL: 'right-left',
};

/** Deeper namespaces would make names that grow with the square of the input. */
const MAX_NESTING = 20;
/** Each nested namespace repeats the names around it in its key, which has to end for the same reason. */
const MAX_NESTED_NAME = 1000;
/** The name and the id of a namespace without one: names in backticks, such as `A..B`, have empty parts. */
const UNNAMED = '.';

/** An entity code, such as `#60;` or `#lt;`; at the start of a member it is no visibility `#`. */
const ENTITY_AT_START = /^#(\d{1,7}|amp|lt|gt|quot|apos|nbsp|colon|semi);/;
/** A member that says nothing but a name. */
const BARE = /^[^\s:()=]+$/;

// All patterns are sticky and cannot backtrack: each character fits one branch only.
const NAME = /(?:[\p{L}\p{M}\p{N}_]|[-.](?=[\p{L}\p{N}_]))+/uy;
const QUOTED = /"([^"]*)"/y;
const BACKTICKED = /`([^`]+)`/y;
// Mermaid takes each head on either side; the side, not the way it points, says which end has it.
// An `o` that a name goes on after is no head but its first letter: `A --order`. The `\b` is Mermaid's.
const ARROW = /(<\||\|>|<|>|\*|o(?=--|\.\.)|\(\))?(--|\.\.)(<\||\|>|<|>|\*|o\b|\(\))?/y;
// Without the `:` or the `{` these are names of classes.
const ACC_TITLE = /accTitle[ \t\f\v\u00a0\ufeff]*:/y;
const ACC_DESCR = /accDescr[ \t\f\v\u00a0\ufeff]*:/y;
const ACC_DESCR_BLOCK = /accDescr[ \t\f\v\u00a0\ufeff]*\{/y;
const HIDE_EMPTY_MEMBERS = /hide[ \t]+empty[ \t]+members[ \t]+box(?![\p{L}\p{M}\p{N}_])/uy;

interface Draft {
  readonly key: string;
  name: string;
  generic: string;
  package?: Namespace;
  stereotype?: string;
  abstract?: boolean;
  readonly attributes: Attribute[];
  readonly methods: Method[];
  readonly notes: string[];
}

interface Namespace {
  /** Unique in the diagram: the names of the namespaces around it, joined with dots. */
  readonly key: string;
  /** The short name, as written; a later statement with a label of its own sets it. */
  name: string;
  /** The namespace this one lies in. */
  readonly parent?: Namespace;
  /** 1 for a namespace in no other one. A dotted name makes several levels in one statement. */
  readonly depth: number;
}

interface Link {
  readonly kind: RelationKind;
  readonly from: string;
  readonly to: string;
  readonly navigable?: Navigability;
  readonly label: string;
  readonly multiplicity: { readonly from: string; readonly to: string };
}

/** A text in which `\n` and `<br>` break the line, as Mermaid draws it. */
const multiline = (raw: string): string => decode(raw.replace(/\\n|<br\s?\/?>/gi, '\n').trim());

/** The short name of a namespace from its part of a dotted name, which may be blank in backticks. */
const namespaceName = (part: string): string => (part.trim() ? part : UNNAMED);

class Reader extends MermaidSource {
  private readonly classes = new Map<string, Draft>();
  private readonly packages = new Map<string, Namespace>();
  private readonly namespaces: Namespace[] = [];
  private readonly links: Link[] = [];
  /** The attributes that are only a name, without a visibility: the values of an enumeration. */
  private readonly bare = new Set<Attribute>();
  private readonly noted: { readonly key: string; readonly text: string }[] = [];
  private readonly found = new Set<Note>();
  private direction?: Direction;
  private description = '';

  protected settings(): void {
    this.found.add('settings');
  }

  read(fallback: string): Imported<ClassDiagram> {
    this.header();
    for (let cursor = this.line(); cursor; cursor = this.line()) this.statement(cursor);
    const open = this.namespaces.length;
    if (open > 0) this.failAtEnd('The "}" of a namespace is missing');
    return { model: this.model(fallback), notes: this.notes() };
  }

  private header(): void {
    let cursor = this.line();
    if (cursor && cursor.text.trim() === '---') {
      this.frontmatter(cursor);
      cursor = this.line();
    }
    if (!cursor) this.failAtEnd('There is no "classDiagram"');
    const start = cursor.at;
    if (!cursor.keyword('classDiagram') && !cursor.keyword('classDiagram-v2')) {
      cursor.fail(
        'Only class, sequence, state and entity-relationship diagrams, mind maps and flowcharts are read; "classDiagram", "sequenceDiagram", "stateDiagram-v2", "stateDiagram", "erDiagram", "mindmap", "flowchart" or "graph" is expected here',
        start,
      );
    }
    this.end(cursor);
  }

  private statement(cursor: Cursor): void {
    const start = cursor.at;
    if (cursor.take('}')) {
      if (!this.namespaces.pop()) cursor.fail('There is nothing for this "}" to close', start);
      this.closeNamespaces(cursor);
    } else if (cursor.keyword('direction')) {
      const word = cursor.match(NAME)?.[0] ?? '';
      if (!Object.hasOwn(DIRECTIONS, word)) cursor.fail('A direction is TB, BT, LR or RL', start);
      this.direction = DIRECTIONS[word];
      this.end(cursor);
    } else if (cursor.keyword('namespace')) {
      this.namespace(cursor);
    } else if (cursor.keyword('class')) {
      this.classStatement(cursor);
    } else if (cursor.keyword('note')) {
      this.note(cursor);
    } else if (cursor.take('<<')) {
      const annotation = this.annotation(cursor);
      cursor.space();
      this.annotate(this.declare(this.reference(cursor)), annotation);
      this.end(cursor);
    } else if (
      cursor.keyword('style') ||
      cursor.keyword('classDef') ||
      cursor.keyword('cssClass') ||
      cursor.keyword('linkStyle')
    ) {
      this.found.add('styles');
    } else if (cursor.keyword('link')) {
      this.found.add('links');
    } else if (cursor.keyword('callback')) {
      this.found.add('callbacks');
    } else if (cursor.keyword('click')) {
      this.reference(cursor);
      cursor.space();
      this.found.add(cursor.keyword('href') ? 'links' : 'callbacks');
    } else if (cursor.match(ACC_TITLE)) {
      this.title = clean(cursor.rest());
    } else if (cursor.match(ACC_DESCR)) {
      this.description = clean(cursor.rest());
    } else if (cursor.match(ACC_DESCR_BLOCK)) {
      this.description = this.block(cursor);
    } else if (cursor.match(HIDE_EMPTY_MEMBERS)) {
      this.found.add('settings');
      this.end(cursor);
    } else {
      this.relationOrMember(cursor);
    }
  }

  private namespace(cursor: Cursor): void {
    const name = this.reference(cursor);
    cursor.space();
    // A label names the last part of a dotted name; the short name of that part is the default.
    const parts = name.key.split('.');
    const written = this.label(cursor);
    const label = written || namespaceName(parts.at(-1)!) + name.generic;
    if (!cursor.take('{')) cursor.fail('A "{" is expected');
    // As Mermaid does, each part of a dotted name is a namespace of its own, in the one before it.
    // Its key is the names up to it, joined with dots, so `A.B` and a nested `B` in `A` are one.
    let parent = this.namespaces.at(-1);
    let namespace: Namespace | undefined;
    for (const [index, short] of parts.entries()) {
      const depth = (parent?.depth ?? 0) + 1;
      if (depth > MAX_NESTING) cursor.fail('Namespaces are nested too deeply');
      if (parent && parent.key.length + short.length >= MAX_NESTED_NAME) {
        cursor.fail('The names of nested namespaces are too long');
      }
      const key = parent ? `${parent.key}.${short}` : short;
      const last = index === parts.length - 1;
      namespace = this.packages.get(key);
      if (!namespace) {
        namespace = {
          key,
          name: last ? label : namespaceName(short),
          ...(parent && { parent }),
          depth,
        };
        this.packages.set(key, namespace);
      } else if (last && written) {
        // As Mermaid's `addNamespace`: a later label of an existing namespace replaces its name.
        namespace.name = written;
      }
      parent = namespace;
    }
    this.namespaces.push(namespace!);
    if (cursor.done()) return;
    // What Mermaid lets follow on the same line. `MAX_NESTING` ends the recursion.
    if (cursor.keyword('class')) this.classStatement(cursor);
    else if (cursor.keyword('note')) this.note(cursor);
    else if (cursor.keyword('namespace')) this.namespace(cursor);
    else if (cursor.text[cursor.at] === '}') this.closeNamespaces(cursor);
    else cursor.fail('A new line is expected after "{"');
  }

  /** The end of a line, on which `}` may close the namespaces around it. */
  private closeNamespaces(cursor: Cursor): void {
    cursor.space();
    while (this.namespaces.length > 0 && cursor.take('}')) {
      this.namespaces.pop();
      cursor.space();
    }
    this.end(cursor);
  }

  /** A class name, plain or in backticks, with its generic type if it has one. */
  private reference(cursor: Cursor): { key: string; generic: string } {
    const name = cursor.match(BACKTICKED)?.[1] ?? cursor.match(NAME)?.[0];
    if (name === undefined) cursor.fail('A name is expected');
    let generic = '';
    if (cursor.text[cursor.at] === '~') {
      // Up to the last `~` before the first character that ends a name.
      const from = cursor.at;
      let depth = 0;
      let end = from;
      for (let at = from; at < cursor.text.length; at++) {
        const c = cursor.text[at]!;
        if (c === '~') {
          if (/[\p{L}\p{N}_]/u.test(cursor.text[at + 1] ?? '') && cursor.text[at - 1] !== '~') {
            depth++;
          } else depth--;
          end = at + 1;
          if (depth <= 0) break;
        } else if (depth <= 0 || '["{:'.includes(c)) break;
      }
      cursor.at = end;
      generic = generics(cursor.text.slice(from, end));
    }
    return { key: name, generic };
  }

  /** The text of `["Name"]` if it stands here; spaces within the brackets and after them are skipped. */
  private label(cursor: Cursor): string | undefined {
    if (!cursor.take('[')) return undefined;
    cursor.space();
    const quoted = cursor.match(QUOTED);
    cursor.space();
    if (!quoted || !cursor.take(']')) cursor.fail('A label is written as ["Name"]');
    cursor.space();
    return clean(quoted[1]!);
  }

  /** The class of this name, made at its first mention, in the namespace it is declared in. */
  private declare({ key, generic }: { key: string; generic: string }): Draft {
    let draft = this.classes.get(key);
    if (!draft) {
      draft = { key, name: key, generic, attributes: [], methods: [], notes: [] };
      this.classes.set(key, draft);
    }
    if (generic) draft.generic = generic;
    return draft;
  }

  private classStatement(cursor: Cursor): void {
    const draft = this.declare(this.reference(cursor));
    draft.package = this.namespaces.at(-1) ?? draft.package;
    cursor.space();
    const label = this.label(cursor);
    if (label !== undefined) draft.name = label || draft.key;
    if (cursor.take(':::')) {
      this.reference(cursor);
      this.found.add('styles');
      cursor.space();
    }
    if (cursor.take('<<')) {
      this.annotate(draft, this.annotation(cursor));
      cursor.space();
    }
    if (cursor.take('{')) this.body(draft, cursor);
    else this.closeNamespaces(cursor);
  }

  /** The members between `{` and `}`, one on each line. */
  private body(draft: Draft, first: Cursor): void {
    let cursor = first;
    cursor.space();
    while (true) {
      if (cursor.take('}')) {
        this.closeNamespaces(cursor);
        return;
      }
      if (!cursor.done()) {
        const start = cursor.at;
        let line = cursor.rest();
        // `{ +name }` on one line: a last `}` that no `{` opened.
        // Any more of them close the namespaces around the class.
        let closed = 0;
        while (
          closed <= this.namespaces.length &&
          line.endsWith('}') &&
          count(line, '}') > count(line, '{')
        ) {
          line = line.slice(0, -1).trim();
          closed++;
        }
        this.member(draft, line, cursor, start);
        if (closed > 0) {
          this.namespaces.length -= closed - 1;
          return;
        }
      }
      if (this.next >= this.lines.length) this.failAtEnd('The "}" of a class is missing');
      cursor = this.load();
      if (cursor.take('%%')) cursor.rest();
    }
  }

  /** What follows `<<`. */
  private annotation(cursor: Cursor): string {
    const end = cursor.text.indexOf('>>', cursor.at);
    if (end < 0) cursor.fail('The ">>" is missing');
    const annotation = cursor.text.slice(cursor.at, end);
    cursor.at = end + 2;
    return annotation;
  }

  /** `<<abstract>>` and `<<interface, abstract>>` mark the class as abstract. */
  private annotate(draft: Draft, raw: string): void {
    let value = raw.trim();
    const comma = value.lastIndexOf(',');
    if (
      value
        .slice(comma + 1)
        .trim()
        .toLowerCase() === 'abstract'
    ) {
      draft.abstract = true;
      value = value.slice(0, Math.max(comma, 0)).trim();
    }
    const stereotype = decode(value);
    if (!stereotype) return;
    if (draft.stereotype === undefined) draft.stereotype = stereotype;
    else if (draft.stereotype !== stereotype) this.found.add('stereotypes');
  }

  private member(draft: Draft, line: string, cursor: Cursor, at: number): void {
    if (line.startsWith('<<')) {
      if (!line.endsWith('>>')) cursor.fail('The ">>" is missing', at);
      this.annotate(draft, line.slice(2, -2));
      return;
    }
    let rest = line;
    const sign = ENTITY_AT_START.test(rest)
      ? undefined
      : VISIBILITIES.find((v) => rest.startsWith(v));
    const visibility: Visibility = sign ?? '+';
    if (sign) rest = rest.slice(1);
    const open = rest.indexOf('(');
    const colon = rest.indexOf(':');
    // A `(` after the colon belongs to the type of an attribute, e.g. `() => void`.
    if (open >= 0 && (colon < 0 || open < colon)) {
      const close = closing(rest, open);
      if (close === undefined) cursor.fail('The ")" of the parameters is missing', at);
      const name = clean(generics(rest.slice(0, open)));
      if (!name) cursor.fail('The member has no name', at);
      // The marks stand right after `)` or at the end of the line.
      const first = classifiers(rest.slice(close + 1).trim(), 'start');
      const last = classifiers(first.text, 'end');
      let after = last.text;
      if (after.startsWith(':')) after = after.slice(1);
      draft.methods.push({
        visibility,
        ...((first.static || last.static) && { static: true }),
        ...((first.abstract || last.abstract) && { abstract: true }),
        name,
        params: clean(generics(rest.slice(open + 1, close))),
        returns: clean(generics(after)),
      });
      return;
    }
    const marked = classifiers(rest.trim(), 'end');
    if (marked.abstract) this.found.add('abstractAttributes');
    rest = marked.text;
    // A value of an enumeration has no mark of a static member.
    const bare = !sign && !marked.static && BARE.test(rest);
    let name: string;
    let type = '';
    // A default value, `= …`, stays with the type as UML writes it; a `:` in it belongs to it.
    const equals = rest.indexOf('=');
    const separator = rest.indexOf(':');
    if (separator >= 0 && (equals < 0 || separator < equals)) {
      name = rest.slice(0, separator);
      type = rest.slice(separator + 1);
    } else {
      // Mermaid's other way: `String name`.
      const declared = equals < 0 ? rest : rest.slice(0, equals).trim();
      const space = lastSpace(declared);
      name = declared.slice(space + 1);
      if (space >= 0) type = declared.slice(0, space);
      // Without a type the default value stays with the name.
      if (equals >= 0) {
        if (type) type = `${type} ${rest.slice(equals)}`;
        else name = rest;
      }
    }
    name = clean(generics(name));
    if (!name) cursor.fail('The member has no name', at);
    const attribute = {
      visibility,
      ...(marked.static && { static: true }),
      name,
      type: clean(generics(type)),
    };
    if (bare) this.bare.add(attribute);
    draft.attributes.push(attribute);
  }

  private note(cursor: Cursor): void {
    let target: string | undefined;
    if (cursor.keyword('for')) {
      target = this.reference(cursor).key;
      cursor.space();
    }
    const start = cursor.at;
    if (!cursor.take('"')) cursor.fail('The text of a note is written in quotes');
    // The text may run over several lines.
    const parts: string[] = [];
    let part = cursor.text.slice(cursor.at);
    let last = cursor;
    while (!part.includes('"')) {
      parts.push(part);
      if (this.next >= this.lines.length) cursor.fail('The closing quote is missing', start);
      last = this.load();
      part = last.text;
    }
    const close = part.indexOf('"');
    parts.push(part.slice(0, close));
    last.at = last === cursor ? cursor.at + close + 1 : close + 1;
    this.closeNamespaces(last);
    if (target === undefined) this.found.add('notes');
    else this.noted.push({ key: target, text: multiline(parts.join('\n')) });
  }

  private relationOrMember(cursor: Cursor): void {
    const start = cursor.at;
    const left = this.reference(cursor);
    cursor.space();
    if (cursor.take(':::')) {
      this.reference(cursor);
      this.found.add('styles');
      cursor.space();
    }
    // `Name : member`.
    if (cursor.take(':')) {
      cursor.space();
      const at = cursor.at;
      const line = cursor.rest();
      if (!line) cursor.fail('A member is expected', at);
      this.member(this.declare(left), line, cursor, at);
      return;
    }
    const fromMultiplicity = this.cardinality(cursor);
    const arrow = cursor.match(ARROW);
    if (!arrow) cursor.fail('This is no statement of a class diagram', start);
    cursor.space();
    const toMultiplicity = this.cardinality(cursor);
    const right = this.reference(cursor);
    cursor.space();
    if (cursor.take(':::')) {
      this.reference(cursor);
      this.found.add('styles');
      cursor.space();
    }
    let label = '';
    if (cursor.take(':')) label = clean(cursor.rest());
    this.end(cursor);

    const [, head = '', body = '', tail = ''] = arrow;
    if (head === '()' || tail === '()') {
      this.found.add('lollipops');
      this.declare(head === '()' ? right : left);
      return;
    }
    this.declare(left);
    this.declare(right);
    const { kind, reversed, navigable } = this.relationKind(head, body === '..', tail);
    const ends = { from: fromMultiplicity, to: toMultiplicity };
    this.links.push({
      kind,
      from: reversed ? right.key : left.key,
      to: reversed ? left.key : right.key,
      ...(navigable && { navigable }),
      label,
      multiplicity: reversed ? { from: ends.to, to: ends.from } : ends,
    });
  }

  private cardinality(cursor: Cursor): string {
    const quoted = cursor.match(QUOTED);
    if (quoted) cursor.space();
    else if (cursor.text[cursor.at] === '"') cursor.fail('The closing quote is missing');
    return clean(quoted?.[1] ?? '');
  }

  /**
   * What an arrow means. `reversed` says that the relation goes from the right to the left, seen from
   * `from` to `to` of the model.
   */
  private relationKind(
    head: string,
    dashed: boolean,
    tail: string,
  ): { kind: RelationKind; reversed: boolean; navigable?: Navigability } {
    for (const [mark, kind] of [
      ['|', dashed ? 'realization' : 'inheritance'],
      ['*', 'composition'],
      ['o', 'aggregation'],
    ] as const) {
      const atHead = head.includes(mark);
      if (!atHead && !tail.includes(mark)) continue;
      if (mark !== '|' && dashed) this.found.add('dotted');
      if (head && tail) this.found.add('twoWay');
      // A triangle points at `to`, a diamond sits at `from`.
      return { kind, reversed: mark === '|' ? atHead : !atHead };
    }
    if (dashed) {
      if (head && tail) this.found.add('twoWay');
      if (!head && !tail) this.found.add('dashed');
      return { kind: 'dependency', reversed: head !== '' && !tail };
    }
    // A solid line keeps the order of its classes; a head says which end is navigable.
    const navigable = head ? (tail ? 'both' : 'from') : tail ? 'to' : undefined;
    return { kind: 'association', reversed: false, ...(navigable && { navigable }) };
  }

  private model(fallback: string): ClassDiagram {
    for (const { key, text } of this.noted) {
      const draft = this.classes.get(key);
      if (!draft) this.found.add('notes');
      else if (text) draft.notes.push(text);
    }
    const id = ids();
    const packageIds = new Map<Namespace, string>();
    const packages = [...this.packages.values()].map((namespace) => {
      // A namespace is made after the one it lies in, so that one has its id already.
      const result = {
        id: id(namespace.key || UNNAMED),
        name: namespace.name,
        ...(namespace.parent && { parent: packageIds.get(namespace.parent)! }),
      };
      packageIds.set(namespace, result.id);
      return result;
    });
    const classIds = new Map<string, string>();
    const drafts = [...this.classes.values()];
    const classes = drafts.map((draft) => {
      const own = id(draft.key);
      classIds.set(draft.key, own);
      const enumeration = ENUMERATION_STEREOTYPES.includes(draft.stereotype?.toLowerCase() ?? '');
      const isValue = (attribute: Attribute) => enumeration && this.bare.has(attribute);
      const values = draft.attributes.filter(isValue).map(({ name }) => name);
      return {
        id: own,
        name: draft.name + draft.generic,
        ...(draft.package && { package: packageIds.get(draft.package)! }),
        ...(draft.stereotype !== undefined && { stereotype: draft.stereotype }),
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
    // The writer gives a diagram without classes a direction, as Mermaid wants a statement.
    const direction =
      classes.length === 0 && this.direction === 'top-bottom' ? undefined : this.direction;
    const diagram: ClassDiagram = {
      kind: CLASS_DIAGRAM_KIND,
      version: CLASS_DIAGRAM_VERSION,
      name: this.title || fallback || 'Untitled',
      ...(direction && { direction }),
      packages,
      classes,
      relations,
    };
    // The writer ends `accDescr` with a sentence on what is drawn, which is no description.
    const sentence = describeClassDiagram(diagram);
    let description = this.description === sentence ? '' : this.description;
    if (description.endsWith(` ${sentence}`)) {
      description = description.slice(0, -sentence.length - 1).trim();
    }
    if (!description) return diagram;
    const { kind, version, name, ...rest } = diagram;
    return { kind, version, name, description, ...rest };
  }

  private notes(): string[] {
    return (Object.keys(NOTES) as Note[])
      .filter((note) => this.found.has(note))
      .map((note) => NOTES[note]);
  }
}

/** Takes `*` and `$` off one side of a text, and says which it had. */
function classifiers(
  value: string,
  side: 'start' | 'end',
): { text: string; static: boolean; abstract: boolean } {
  const found = { static: false, abstract: false };
  let from = 0;
  let to = value.length;
  while (from < to) {
    const c = value[side === 'start' ? from : to - 1];
    if (c === '*') found.abstract = true;
    else if (c === '$') found.static = true;
    else break;
    if (side === 'start') from++;
    else to--;
  }
  return { text: value.slice(from, to).trim(), ...found };
}

function count(text: string, char: string): number {
  return text.split(char).length - 1;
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

/** The last space outside `<…>` and `~…~`, as in `Map~K, V~ entries`. */
function lastSpace(text: string): number {
  const shown = generics(text);
  // `generics` keeps the length: each `~` becomes one character.
  let depth = 0;
  for (let at = shown.length - 1; at >= 0; at--) {
    const c = shown[at];
    if (c === '>') depth++;
    else if (c === '<' && depth > 0) depth--;
    else if (depth === 0 && (c === ' ' || c === '\t')) return at;
  }
  return -1;
}

/**
 * A class diagram from the Mermaid text of a `classDiagram`. `name` is the name of the diagram when
 * the text has no title. The notes say what Cartouche has no place for, once per kind of thing.
 *
 * @throws DiagramFormatError with the line and column in `range`
 */
export function readClassDiagramMermaid(
  text: string,
  { name = '' }: { readonly name?: string } = {},
): Imported<ClassDiagram> {
  return new Reader(text).read(name);
}
