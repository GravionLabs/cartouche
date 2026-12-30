// What a reader finds in one file, the same for every language (ADR 0993): the shared step in class-diagram.ts makes
// the diagram from it.

import type { Visibility } from '@gravionlabs/cartouche-uml';

export interface CodeModel {
  readonly types: readonly CodeType[];
  /** What the file imports for all files, as `global using` does; absent for none. */
  readonly globalImports?: readonly CodeImport[];
  /** What the reader left out. */
  readonly notes: readonly CodeNote[];
}

export interface CodeNote {
  /** Counted from 1. */
  readonly line: number;
  readonly message: string;
}

/** One declaration of a type; a type in several parts has several. */
export interface CodeType {
  /** The full name of the namespace or module; absent outside of one. */
  readonly namespace?: string;
  /** The names of the types around this one, the outermost first, and its own as the last. */
  readonly names: readonly CodeName[];
  /** Absent for a plain class. */
  readonly stereotype?: string;
  readonly abstract: boolean;
  /** Whether the declaration is one part of a type that others may add to. */
  readonly partial: boolean;
  /** The values of an enumeration. */
  readonly values: readonly CodeValue[];
  /** The base classes and interfaces, in the order of the code. */
  readonly bases: readonly CodeBase[];
  /** What the file imports where the declaration stands. */
  readonly imports: readonly CodeImport[];
  /** Whether it is public by itself, whatever the types around it are. */
  readonly public: boolean;
  readonly members: readonly CodeMember[];
  /** The members that a class diagram has no place for. */
  readonly unread: readonly CodeUnread[];
  /** The line of the name, counted from 1. */
  readonly line: number;
  /** The place of the name in the text of the file. */
  readonly offset: number;
}

/** A type as a place in the code names it. */
export interface CodeTypeRef {
  /** The names between the dots, each with `~<n>` for `n` type arguments; empty when it has none. */
  readonly path: readonly string[];
  /** Named from the root, past everything around it; absent rather than `false`. */
  readonly absolute?: boolean;
  /** Whether it may be empty. */
  readonly nullable: boolean;
  /** What a collection holds. */
  readonly element?: CodeTypeRef;
  /** The type arguments that are not the `element`, and the types of a tuple. */
  readonly parts: readonly CodeTypeRef[];
}

export interface CodeBase {
  /** As written. */
  readonly text: string;
  readonly ref: CodeTypeRef;
  /** The place in the text of the file. */
  readonly offset: number;
}

/** A `using` line: it imports a namespace, or gives a type or namespace another name. */
export interface CodeImport {
  /** Absent for the import of a namespace. */
  readonly alias?: string;
  readonly target: CodeTypeRef;
  /** The namespace the line stands in. */
  readonly namespace?: string;
}

export interface CodeName {
  readonly name: string;
  readonly typeParameters: readonly string[];
}

export interface CodeValue {
  readonly name: string;
  /** The place in the text of the file. */
  readonly offset: number;
}

export interface CodeMember {
  readonly kind: 'attribute' | 'method';
  readonly name: string;
  readonly visibility: Visibility;
  readonly static: boolean;
  readonly abstract: boolean;
  /** Of an attribute its type, of a method what it returns; empty when not said. */
  readonly type: string;
  /** Of a method only. */
  readonly params: readonly CodeParameter[];
  /** The types it names: of an attribute its type, of a method what it returns and takes. */
  readonly refs: readonly CodeTypeRef[];
  /** Of a generic method only. */
  readonly typeParameters?: readonly string[];
  /** Whether the member may be declared a second time, in another part. */
  readonly partial: boolean;
  /** Declared by a parameter of the type; a declared member of the same name stands instead of it. */
  readonly positional?: boolean;
  /** The place in the text of the file. */
  readonly offset: number;
}

export interface CodeParameter {
  readonly name: string;
  /** Empty when not said. */
  readonly type: string;
  /** Such as `ref`: they tell overloads apart, and a diagram does not show them. */
  readonly modifiers: string;
}

export interface CodeUnread {
  /** The place in the text of the file. */
  readonly offset: number;
  readonly public: boolean;
}

/** The name that no other type has, and the id of its class, e.g. `Shop.Page~1+Item`. */
export function qualifiedName({ namespace, names }: Pick<CodeType, 'namespace' | 'names'>): string {
  const type = names
    .map(({ name, typeParameters: { length } }) => (length > 0 ? `${name}~${length}` : name))
    .join('+');
  return namespace === undefined ? type : `${namespace}.${type}`;
}

/** The name as the diagram shows it, without the namespace, e.g. `Page<T>.Item`. */
export function shownName({ names }: Pick<CodeType, 'names'>): string {
  return names
    .map(({ name, typeParameters }) =>
      typeParameters.length > 0 ? `${name}<${typeParameters.join(', ')}>` : name,
    )
    .join('.');
}

/**
 * Joins what was read from the same file with different branches of its conditions: a declaration at
 * the same place is one, with the values and members of all readings.
 */
export function joinReadings(readings: readonly CodeModel[]): CodeModel {
  const types = new Map<string, CodeType>();
  for (const type of readings.flatMap((reading) => reading.types)) {
    const key = `${type.offset} ${qualifiedName(type)}`;
    const known = types.get(key);
    types.set(
      key,
      known
        ? {
            ...known,
            abstract: known.abstract || type.abstract,
            partial: known.partial || type.partial,
            public: known.public || type.public,
            values: joinByPlace(known.values, type.values),
            bases: joinByPlace(known.bases, type.bases),
            imports: unique([...known.imports, ...type.imports]),
            members: joinByPlace(known.members, type.members),
            unread: joinByPlace(known.unread, type.unread),
          }
        : type,
    );
  }
  const notes = new Map(
    readings
      .flatMap((reading) => reading.notes)
      .map((note) => [`${note.line} ${note.message}`, note]),
  );
  const globalImports = unique(readings.flatMap((reading) => reading.globalImports ?? []));
  return {
    types: [...types.values()],
    ...(globalImports.length > 0 && { globalImports }),
    notes: [...notes.values()],
  };
}

/** Each import once. */
export const unique = <T>(values: readonly T[]): T[] => [
  ...new Map(values.map((value) => [JSON.stringify(value), value])).values(),
];

function joinByPlace<T extends { readonly offset: number }>(
  a: readonly T[],
  b: readonly T[],
): readonly T[] {
  const byPlace = new Map([...a, ...b].map((value) => [value.offset, value]));
  return [...byPlace.values()].sort((x, y) => x.offset - y.offset);
}
