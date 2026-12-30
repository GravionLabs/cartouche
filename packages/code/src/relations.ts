// The relations of a class diagram, the same for every language (ADR 0993): it looks up the names that
// a reader found among the types of the files, and makes the relations of those that mean one.

import type { Multiplicity, Relation, RelationKind } from '@gravionlabs/cartouche-uml';
import type { CodeImport, CodeMember, CodeType, CodeTypeRef } from './model';
import { shownName } from './model';

/** One declaration of a type, with its file. */
export interface DeclaredPart {
  readonly path: string;
  readonly type: CodeType;
}

/** A type of the files, drawn or not. */
export interface DeclaredType {
  /** All its declarations, with the parts of a partial type. */
  readonly parts: readonly DeclaredPart[];
}

export interface RelationsInput {
  /** By id. */
  readonly types: ReadonlyMap<string, DeclaredType>;
  /** The types that are drawn, each with the members that are drawn of it. */
  readonly drawn: ReadonlyMap<string, readonly CodeMember[]>;
  /** What holds for all files, such as `global using`. */
  readonly globalImports: readonly CodeImport[];
  /** Whether a type that only methods use gets a dependency. */
  readonly dependencies: boolean;
}

export interface Relations {
  /** Sorted by id, and no id twice. */
  readonly relations: readonly Relation[];
  /** The members that are drawn as an association, not as an attribute. */
  readonly associated: ReadonlySet<CodeMember>;
  readonly warnings: readonly {
    readonly path: string;
    readonly line: number;
    readonly message: string;
  }[];
}

/** Where a name stands. */
interface Scope {
  readonly namespace: string | undefined;
  /** The paths of the types around the place, the innermost last. */
  readonly enclosing: readonly (readonly string[])[];
  readonly imports: readonly CodeImport[];
  readonly typeParameters: ReadonlySet<string>;
}

interface Found {
  /** The ids that fit: none, one, or several. */
  readonly ids: readonly string[];
  /** The reference with an alias resolved, and where its parts stand. */
  readonly ref: CodeTypeRef;
  readonly scope: Scope;
}

/** A type by the names of its namespaces and types, joined by `.`. */
type Index = ReadonlyMap<
  string,
  readonly { readonly id: string; readonly namespace: string | undefined }[]
>;

export function relationsOf({
  types,
  drawn,
  globalImports,
  dependencies,
}: RelationsInput): Relations {
  const index = indexOf(types);
  const relations = new Map<string, Relation>();
  const associated = new Set<CodeMember>();
  const warnings = new Map<string, Relations['warnings'][number]>();
  /** The bases of each class so far, to find circles. */
  const parents = new Map<string, string[]>();

  const add = (
    from: string,
    kind: RelationKind,
    to: string,
    more: Partial<Relation> = {},
    member?: string,
  ): void => {
    const id = [from, kind, to, ...(member === undefined ? [] : [member])].join('/');
    if (!relations.has(id)) relations.set(id, { id, kind, from, to, ...more });
  };

  for (const from of [...drawn.keys()].sort()) {
    const { parts } = types.get(from)!;
    const first = parts[0]!;
    const name = shownName(first.type);
    const warn = (part: DeclaredPart, key: string, message: string): void => {
      const { path, type } = part;
      warnings.set(JSON.stringify([from, key]), { path, line: type.line, message });
    };
    const ambiguous = (part: DeclaredPart, { ids, ref }: Found): void => {
      const written = shownPath(ref.path);
      const fit = [...ids].sort().join(', ');
      const message = `"${written}" in "${name}" fits several types, so no relation is drawn for it: ${fit}`;
      warn(part, `several ${written}`, message);
    };
    const scopeOf = ({ type }: DeclaredPart, own: boolean, method?: CodeMember): Scope => {
      const names = type.names.map(({ name: n, typeParameters: { length } }) =>
        length > 0 ? `${n}~${length}` : n,
      );
      const depth = own ? names.length : names.length - 1;
      const namespace = type.namespace?.split('.') ?? [];
      return {
        namespace: type.namespace,
        enclosing: Array.from({ length: depth }, (_, i) => [
          ...namespace,
          ...names.slice(0, i + 1),
        ]),
        imports: [...type.imports, ...globalImports],
        typeParameters: new Set([
          ...type.names.flatMap(({ typeParameters }) => typeParameters),
          ...(method?.typeParameters ?? []),
        ]),
      };
    };
    /** The types that the files of this class name outside of the methods. */
    const used = new Set<string>();

    const unknown = new Map<string, DeclaredPart>();
    for (const part of parts) {
      const scope = scopeOf(part, false);
      for (const { text, ref } of part.type.bases) {
        for (const id of mentioned(index, ref, scope)) used.add(id);
        const found = lookUp(index, ref, scope);
        const [to, ...others] = found.ids;
        if (to === undefined) {
          unknown.set(text, unknown.get(text) ?? part);
        } else if (others.length > 0) {
          ambiguous(part, found);
        } else if (drawn.has(to)) {
          const isInterface = (id: string): boolean =>
            types.get(id)!.parts[0]!.type.stereotype === 'interface';
          if (isInterface(to) && !isInterface(from)) {
            add(from, 'realization', to);
          } else if (reaches(parents, to, from)) {
            const base = shownName(types.get(to)!.parts[0]!.type);
            const message = `The base "${base}" of "${name}" closes a circle of base classes and is not drawn`;
            warn(part, `circle ${to}`, message);
          } else if (!parents.get(from)?.includes(to)) {
            parents.set(from, [...(parents.get(from) ?? []), to]);
            add(from, 'inheritance', to);
          }
        }
      }
    }
    if (unknown.size > 0) {
      const bases = [...unknown.keys()].map((text) => `"${text}"`).join(', ');
      const message =
        unknown.size === 1
          ? `The base ${bases} of "${name}" is not drawn: it is not in the given files`
          : `The bases ${bases} of "${name}" are not drawn: they are not in the given files`;
      warn([...unknown.values()][0]!, 'unknown', message);
    }

    const partOf = new Map(parts.flatMap((part) => part.type.members.map((m) => [m, part])));
    const members = drawn.get(from)!;
    for (const member of members) {
      if (member.kind !== 'attribute') continue;
      const part = partOf.get(member)!;
      const scope = scopeOf(part, true);
      for (const ref of member.refs) {
        for (const id of mentioned(index, ref, scope)) used.add(id);
        const target = associationTarget(index, ref, scope);
        if (!target) continue;
        const [to, ...others] = target.found.ids;
        if (others.length > 0) {
          ambiguous(part, target.found);
        } else if (drawn.has(to!)) {
          associated.add(member);
          const multiplicity: Multiplicity | undefined = target.multiplicity
            ? { to: target.multiplicity }
            : undefined;
          const more = {
            navigable: 'to' as const,
            label: member.name,
            ...(multiplicity && { multiplicity }),
          };
          add(from, 'association', to!, more, member.name);
        }
      }
    }

    if (!dependencies) continue;
    for (const member of members) {
      if (member.kind !== 'method') continue;
      const part = partOf.get(member)!;
      const scope = scopeOf(part, true, member);
      for (const ref of member.refs) {
        for (const id of mentioned(index, ref, scope, (found) => ambiguous(part, found))) {
          if (id !== from && drawn.has(id) && !used.has(id)) add(from, 'dependency', id);
        }
      }
    }
  }

  return {
    relations: [...relations.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    associated,
    warnings: [...warnings.values()],
  };
}

function indexOf(types: ReadonlyMap<string, DeclaredType>): Index {
  const index = new Map<string, { id: string; namespace: string | undefined }[]>();
  for (const [id, { parts }] of types) {
    const { namespace, names } = parts[0]!.type;
    const key = [
      ...(namespace === undefined ? [] : [namespace]),
      ...names.map(({ name, typeParameters: { length } }) =>
        length > 0 ? `${name}~${length}` : name,
      ),
    ].join('.');
    index.set(key, [...(index.get(key) ?? []), { id, namespace }]);
  }
  return index;
}

/**
 * The types a name means: looked up in the enclosing types, the namespace and its parents, then
 * the aliases and `using` lines. The first place with a fit decides.
 */
function lookUp(index: Index, ref: CodeTypeRef, scope: Scope): Found {
  const found = (ids: readonly string[]): Found => ({ ids, ref, scope });
  const { path } = ref;
  if (path.length === 0 || (path.length === 1 && scope.typeParameters.has(path[0]!))) {
    return found([]);
  }
  const at = (prefix: readonly string[]) => index.get([...prefix, ...path].join('.'));
  const namespace = scope.namespace?.split('.') ?? [];
  const around = ref.absolute
    ? [[]]
    : [...[...scope.enclosing].reverse(), ...prefixesOf(namespace)];
  for (const prefix of around) {
    const hits = at(prefix);
    if (hits) return found(hits.map(({ id }) => id));
  }
  if (ref.absolute) return found([]);

  const aliases = scope.imports.filter(({ alias }) => alias === path[0]);
  if (aliases.length > 0) {
    const results = aliases.map((alias) => throughAlias(index, ref, alias));
    const ids = [...new Set(results.flatMap((result) => result.ids))];
    return { ...results[0]!, ids };
  }

  const ids = scope.imports
    .filter(({ alias }) => alias === undefined)
    .flatMap(({ target, namespace: from }) => {
      // A `using` in a namespace may name a namespace from there.
      for (const prefix of prefixesOf(from?.split('.') ?? [])) {
        const full = [...prefix, ...target.path].join('.');
        const hits = index
          .get([full, ...path].join('.'))
          // A `using` gives the types of a namespace, not its namespaces.
          ?.filter((hit) => hit.namespace === full);
        if (hits?.length) return hits.map(({ id }) => id);
      }
      return [];
    });
  return found([...new Set(ids)]);
}

/** A name that starts with an alias, looked up as what the alias stands for. */
function throughAlias(index: Index, ref: CodeTypeRef, alias: CodeImport): Found {
  const { target, namespace } = alias;
  const [, ...rest] = ref.path;
  const meant: CodeTypeRef =
    rest.length > 0
      ? { ...ref, path: [...target.path, ...rest] }
      : { ...target, nullable: ref.nullable || target.nullable };
  // What an alias stands for is no alias again.
  const scope: Scope = { namespace, enclosing: [], imports: [], typeParameters: new Set() };
  return lookUp(index, meant, scope);
}

/** The namespace itself, the ones around it, and at last none. */
const prefixesOf = (names: readonly string[]): string[][] =>
  Array.from({ length: names.length + 1 }, (_, i) => names.slice(0, names.length - i));

/** The type a field or property leads to, itself or as what a collection holds. */
function associationTarget(
  index: Index,
  ref: CodeTypeRef,
  scope: Scope,
): { found: Found; multiplicity?: string } | undefined {
  let found = lookUp(index, ref, scope);
  let collection = false;
  while (found.ids.length === 0 && found.ref.element) {
    collection = true;
    found = lookUp(index, found.ref.element, found.scope);
  }
  if (found.ids.length === 0) return undefined;
  if (collection) return { found, multiplicity: '0..*' };
  return found.ref.nullable ? { found, multiplicity: '0..1' } : { found };
}

/** Every type that a reference names, also as a type argument; one that fits several is reported. */
function mentioned(
  index: Index,
  ref: CodeTypeRef,
  scope: Scope,
  several: (found: Found) => void = () => {},
): string[] {
  const found = lookUp(index, ref, scope);
  if (found.ids.length > 1) several(found);
  const { parts, element } = found.ref;
  const inner = element ? [element, ...parts] : parts;
  return [
    ...(found.ids.length === 1 ? found.ids : []),
    ...inner.flatMap((part) => mentioned(index, part, found.scope, several)),
  ];
}

/** Whether `goal` is `start` or one of its bases, however far up. */
function reaches(
  parents: ReadonlyMap<string, readonly string[]>,
  start: string,
  goal: string,
): boolean {
  const seen = new Set([start]);
  // A set is iterated including what is added during the loop.
  for (const id of seen) {
    if (id === goal) return true;
    for (const parent of parents.get(id) ?? []) seen.add(parent);
  }
  return false;
}

const shownPath = (path: readonly string[]): string =>
  path.map((name) => name.replace(/~\d+$/, '')).join('.');
