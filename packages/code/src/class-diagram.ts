import {
  CLASS_DIAGRAM_KIND,
  CLASS_DIAGRAM_VERSION,
  type Attribute,
  type Class,
  type ClassDiagram,
  type Method,
  type Package,
} from '@gravionlabs/cartouche-uml';
import {
  type CodeMember,
  type CodeModel,
  type CodeType,
  type CodeValue,
  qualifiedName,
  shownName,
  unique,
} from './model';
import { type DeclaredPart, relationsOf } from './relations';

/** Something that is not in the diagram, or not as the code says it. */
export interface CodeWarning {
  readonly path: string;
  /** Counted from 1. */
  readonly line: number;
  readonly message: string;
}

/** What was read from one file. */
export interface ReadFile {
  readonly path: string;
  readonly model: CodeModel;
}

/** More types than a diagram can show. */
export class TooManyTypesError extends Error {
  override readonly name = 'TooManyTypesError';
  constructor(
    readonly count: number,
    readonly limit: number,
  ) {
    super(
      `The files declare ${count} types, and a diagram takes at most ${limit}. Choose fewer files, or raise the limit.`,
    );
  }
}

export interface ClassDiagramOptions {
  /** The name of the diagram. */
  readonly name: string;
  readonly maxTypes: number;
  /** Leaves out the types and members that are not public. */
  readonly publicOnly?: boolean;
  /** Leaves out attributes and methods, but not the values of an enumeration. */
  readonly withoutMembers?: boolean;
  /** Adds a dependency to each type that only the methods of a class use. */
  readonly dependencies?: boolean;
}

/** A type with the parts joined so far, and the file of the first. */
interface Drawn {
  readonly path: string;
  readonly type: CodeType;
  readonly parts: readonly DeclaredPart[];
}

/**
 * The step from code to diagram that all languages share (ADR 0993): it joins the parts of a type,
 * and makes the packages, the members and the ids. Which of two types stays depends on the order
 * of `files`.
 *
 * @throws TooManyTypesError
 */
export function classDiagramOf(
  files: readonly ReadFile[],
  {
    name,
    maxTypes,
    publicOnly = false,
    withoutMembers = false,
    dependencies = false,
  }: ClassDiagramOptions,
): { readonly diagram: ClassDiagram; readonly warnings: readonly CodeWarning[] } {
  const drawn = new Map<string, Drawn>();
  const warnings: CodeWarning[] = [];
  for (const { path, model } of files) {
    for (const type of [...model.types].sort((a, b) => a.offset - b.offset)) {
      const id = qualifiedName(type);
      const first = drawn.get(id);
      if (!first) {
        drawn.set(id, { path, type, parts: [{ path, type }] });
      } else if (isPartOf(type, first.type)) {
        const parts = [...first.parts, { path, type }];
        drawn.set(id, { path: first.path, type: joinParts(first.type, type), parts });
      } else {
        const places = `${path}:${type.line} is no part of the one in ${first.path}:${first.type.line}`;
        const message = `A second type "${id}" is left out: ${places}`;
        warnings.push({ path, line: type.line, message });
      }
    }
  }
  const chosen = [...drawn].filter(([, { type }]) => !publicOnly || isSeen(type, drawn));
  if (chosen.length > maxTypes) throw new TooManyTypesError(chosen.length, maxTypes);

  const sorted = chosen.sort(([a], [b]) => compareText(a, b));
  const namespaces = new Set(sorted.flatMap(([, { type }]) => type.namespace ?? []));
  const members = new Map(
    sorted.map(([id, { type }]) => [id, membersOf(type, publicOnly)] as const),
  );
  const related = relationsOf({
    types: drawn,
    drawn: members,
    globalImports: unique(files.flatMap(({ model }) => model.globalImports ?? [])),
    dependencies,
  });
  warnings.push(...related.warnings);

  const diagram: ClassDiagram = {
    kind: CLASS_DIAGRAM_KIND,
    version: CLASS_DIAGRAM_VERSION,
    name,
    packages: [...namespaces]
      .sort(compareText)
      .map((namespace): Package => ({ id: packageId(namespace), name: namespace })),
    classes: sorted.map(([id, { path, type }]) => {
      if (withoutMembers) return classOf(id, type, []);
      const unread = type.unread.filter((member) => !publicOnly || member.public).length;
      if (unread > 0)
        warnings.push({ path, line: type.line, message: unreadMessage(type, unread) });
      const attributes = members.get(id)!.filter((member) => !related.associated.has(member));
      return classOf(id, type, attributes);
    }),
    relations: related.relations,
  };
  return { diagram, warnings };
}

/** Sorts by code units: the same on every system, which `localeCompare` is not. */
export const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const packageId = (namespace: string): string => `namespace:${namespace}`;

const isPartOf = (type: CodeType, first: CodeType): boolean =>
  type.partial && first.partial && type.stereotype === first.stereotype;

/** The members of the part come after those of the parts before, whose paths come first. */
const joinParts = (first: CodeType, part: CodeType): CodeType => ({
  ...first,
  abstract: first.abstract || part.abstract,
  public: first.public || part.public,
  members: [...first.members, ...part.members],
  unread: [...first.unread, ...part.unread],
});

/** Whether the type and every type around it is public. */
function isSeen(type: CodeType, drawn: ReadonlyMap<string, Drawn>): boolean {
  return type.names.every((_, i) => {
    const names = type.names.slice(0, i + 1);
    // What is not drawn around it, such as a union, does not hide it.
    return drawn.get(qualifiedName({ namespace: type.namespace, names }))?.type.public ?? true;
  });
}

function unreadMessage(type: CodeType, count: number): string {
  const name = shownName(type);
  return count === 1
    ? `1 operator, indexer or finalizer of "${name}" is left out`
    : `${count} operators, indexers or finalizers of "${name}" are left out`;
}

/**
 * The members that are drawn, each once: the branches of a condition and the two halves of a partial
 * member declare the same one.
 */
function membersOf({ members }: CodeType, publicOnly: boolean): CodeMember[] {
  const declared = new Set(members.filter((m) => !m.positional).map(({ name }) => name));
  const seen = new Set<string>();
  const halves = new Set<string>();
  return members.filter((member) => {
    if (member.positional && declared.has(member.name)) return false;
    const { kind, name, type, params, visibility } = member;
    // What C# tells members of one type apart by.
    const signature = JSON.stringify([kind, name, params.map((p) => [p.modifiers, p.type])]);
    // Without `partial`, two declarations are one only when they say the same.
    const whole = JSON.stringify([signature, type, visibility, member.static, member.abstract]);
    const repeated = seen.has(whole) || (member.partial && halves.has(signature));
    seen.add(whole);
    if (member.partial) halves.add(signature);
    return !repeated && (!publicOnly || visibility === '+');
  });
}

const attributeOf = ({ visibility, static: shared, name, type }: CodeMember): Attribute => ({
  visibility,
  ...(shared && { static: true }),
  name,
  type,
});

const methodOf = (member: CodeMember): Method => ({
  visibility: member.visibility,
  ...(member.static && { static: true }),
  ...(member.abstract && { abstract: true }),
  name: member.name,
  params: member.params.map(({ name, type }) => (type ? `${name}: ${type}` : name)).join(', '),
  returns: member.type,
});

function classOf(id: string, type: CodeType, members: readonly CodeMember[]): Class {
  const { namespace, stereotype, abstract } = type;
  const values = valueNames(type.values);
  return {
    id,
    name: shownName(type),
    ...(namespace !== undefined && { package: packageId(namespace) }),
    ...(stereotype !== undefined && { stereotype }),
    ...(abstract && { abstract }),
    ...(values.length > 0 && { values }),
    attributes: members.filter(({ kind }) => kind === 'attribute').map(attributeOf),
    methods: members.filter(({ kind }) => kind === 'method').map(methodOf),
  };
}

/** Each name once: the branches of a condition can give the same value a different number. */
const valueNames = (values: readonly CodeValue[]): string[] => [
  ...new Set(values.map(({ name }) => name)),
];
