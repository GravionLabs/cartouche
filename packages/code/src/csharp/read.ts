import {
  type CodeBase,
  type CodeImport,
  type CodeModel,
  type CodeName,
  type CodeNote,
  type CodeType,
  type CodeValue,
  shownName,
  unique,
} from '../model';
import { lineOf, type SyntaxNode } from '../parser';
import { hasModifier, identifier, readMembers, typeParameters, typeText } from './members';
import { typeRef } from './type-refs';

/** Deeper than any real code; the qualified names of what lies deeper would fill the memory. */
const MAX_DEPTH = 100;

const TYPES: ReadonlySet<string> = new Set([
  'class_declaration',
  'record_declaration',
  'struct_declaration',
  'interface_declaration',
  'enum_declaration',
]);

const NAMESPACES: ReadonlySet<string> = new Set([
  'namespace_declaration',
  'file_scoped_namespace_declaration',
]);

/** Types that a class diagram has no place for, with the word for them. */
const NOT_DRAWN: ReadonlyMap<string, string> = new Map([
  ['delegate_declaration', 'delegate'],
  ['union_declaration', 'union'],
]);

/** What can hold the declaration of a type without being one. */
const HOLDERS: ReadonlySet<string> = new Set(['compilation_unit', 'declaration_list']);

/** A node to look at, with what it lies in. */
interface Place {
  readonly node: SyntaxNode;
  readonly namespace: string | undefined;
  readonly names: readonly CodeName[];
  readonly depth: number;
  /** Whether the type around it is an interface, where all is public that does not say otherwise. */
  readonly inInterface: boolean;
  /** What the `using` lines around it import. */
  readonly imports: readonly CodeImport[];
}

/** The types of a C# file, from the root of its syntax tree. */
export function readCSharp(root: SyntaxNode): CodeModel {
  const types: CodeType[] = [];
  const notes: CodeNote[] = [];
  const globalImports: CodeImport[] = [];
  // A loop over what it finds on the way, as code can be nested deeper than the stack.
  const places: Place[] = [
    { node: root, namespace: undefined, names: [], depth: 0, inInterface: false, imports: [] },
  ];
  for (const { node, namespace, names, depth, inInterface, imports } of places) {
    const inside = (inner: Partial<Place> = {}): void => {
      const next = { namespace, names, depth, inInterface, imports, ...inner };
      if (next.depth > MAX_DEPTH) {
        const message = `What is nested more than ${MAX_DEPTH} levels deep is left out`;
        notes.push({ line: lineOf(node), message });
        return;
      }
      const found = usings(node, next.namespace);
      globalImports.push(...found.global);
      if (found.local.length > 0) next.imports = [...next.imports, ...found.local];
      for (const child of node.namedChildren) places.push({ ...next, node: child });
    };

    if (NAMESPACES.has(node.type)) {
      const full = [namespace, namespaceName(node)].filter(Boolean).join('.');
      inside({ namespace: full || undefined, depth: depth + 1 });
      continue;
    }

    // `extension(string s) { … }` of C# 14: its members are those of no type of the diagram.
    if (node.type === 'extension_declaration') {
      const owner = shownName({ names });
      const message = `An extension block of "${owner}" is left out: a class diagram has no place for it`;
      notes.push({ line: lineOf(node), message });
      continue;
    }

    const word = NOT_DRAWN.get(node.type);
    const nameNode = word || TYPES.has(node.type) ? node.childForFieldName('name') : null;
    if (nameNode?.text) {
      const name = { name: identifier(nameNode), typeParameters: typeParameters(node) };
      const own = {
        names: [...names, name],
        depth: depth + 1,
        inInterface: node.type === 'interface_declaration',
      };
      if (word) {
        const message = `The ${word} "${name.name}" is left out: a class diagram has no place for it`;
        notes.push({ line: lineOf(nameNode), message });
      } else {
        types.push({
          namespace,
          names: own.names,
          stereotype: stereotype(node),
          abstract: hasModifier(node, 'abstract'),
          partial: hasModifier(node, 'partial'),
          values: values(node),
          bases: bases(node),
          imports,
          public: isPublic(node, inInterface),
          ...readMembers(node),
          line: lineOf(nameNode),
          offset: nameNode.startIndex,
        });
      }
      inside(own);
    } else if (HOLDERS.has(node.type) || node.hasError) {
      // Around a syntax error a type can lie anywhere, also in a method that is not closed.
      inside();
    }
  }
  return {
    types,
    ...(globalImports.length > 0 && { globalImports: unique(globalImports) }),
    notes,
  };
}

/** The `using` lines that are children of a node: those of this file, and those of all files. */
function usings(
  node: SyntaxNode,
  namespace: string | undefined,
): { local: CodeImport[]; global: CodeImport[] } {
  const local: CodeImport[] = [];
  const global: CodeImport[] = [];
  for (const directive of node.namedChildren) {
    if (directive.type !== 'using_directive') continue;
    const has = (word: string): boolean => directive.children.some(({ type }) => type === word);
    // `using static` gives the members of a type, which no relation is made of.
    if (has('static')) continue;
    const name = directive.childForFieldName('name');
    const target = directive.namedChildren.filter(({ type }) => type !== 'comment').at(-1);
    if (!target || target.startIndex === name?.startIndex) continue;
    (has('global') ? global : local).push({
      ...(name && { alias: identifier(name) }),
      target: typeRef(typeText(target)),
      ...(namespace !== undefined && { namespace }),
    });
  }
  return { local, global };
}

/** What stands after the `:` of a type; the number type of an enumeration is no base. */
function bases(node: SyntaxNode): CodeBase[] {
  if (node.type === 'enum_declaration') return [];
  const list = node.namedChildren.find(({ type }) => type === 'base_list');
  return (list?.namedChildren ?? []).flatMap((child) => {
    // `: Base(x)` of a primary constructor
    const type =
      child.type === 'primary_constructor_base_type' ? child.childForFieldName('type') : child;
    if (!type || type.type === 'comment' || type.type === 'argument_list') return [];
    const text = typeText(type);
    return text ? [{ text, ref: typeRef(text), offset: type.startIndex }] : [];
  });
}

/** The name without the spaces and comments that may stand between its parts. */
function namespaceName(node: SyntaxNode): string {
  const name = node.childForFieldName('name');
  return (name?.descendantsOfType('identifier') ?? []).map(identifier).filter(Boolean).join('.');
}

function stereotype(node: SyntaxNode): string | undefined {
  switch (node.type) {
    case 'record_declaration':
      return node.children.some(({ type }) => type === 'struct') ? 'record struct' : 'record';
    case 'struct_declaration':
      return 'struct';
    case 'interface_declaration':
      return 'interface';
    case 'enum_declaration':
      return 'enumeration';
    default:
      return undefined;
  }
}

function isPublic(node: SyntaxNode, inInterface: boolean): boolean {
  if (hasModifier(node, 'public')) return true;
  const restricted = ['private', 'protected', 'internal', 'file'];
  return inInterface && !restricted.some((modifier) => hasModifier(node, modifier));
}

function values(node: SyntaxNode): CodeValue[] {
  if (node.type !== 'enum_declaration') return [];
  return (node.childForFieldName('body')?.namedChildren ?? [])
    .filter(({ type }) => type === 'enum_member_declaration')
    .map((member) => member.childForFieldName('name'))
    .flatMap((name) => (name?.text ? [{ name: identifier(name), offset: name.startIndex }] : []));
}
