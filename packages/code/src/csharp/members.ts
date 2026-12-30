// The members of one type of a C# file, from its declaration in the syntax tree.

import type { Visibility } from '@gravionlabs/cartouche-uml';
import type { CodeMember, CodeParameter, CodeUnread } from '../model';
import type { SyntaxNode } from '../parser';
import { typeRef } from './type-refs';

export interface Members {
  /** In the order of the code. */
  readonly members: readonly CodeMember[];
  /** The operators, indexers and finalizers, which have no place in a class diagram. */
  readonly unread: readonly CodeUnread[];
}

const UNREAD: ReadonlySet<string> = new Set([
  'indexer_declaration',
  'operator_declaration',
  'conversion_operator_declaration',
  'destructor_declaration',
]);

/** What can stand between a type and its members: the conditions, and what could not be read. */
const WRAPPERS: ReadonlySet<string> = new Set([
  'preproc_if',
  'preproc_elif',
  'preproc_else',
  'ERROR',
]);

/** The type that holds the members. */
interface Owner {
  readonly interface: boolean;
  /** Whether the positional parameters are properties, as those of a record are. */
  readonly record: boolean;
}

export function readMembers(node: SyntaxNode): Members {
  const owner: Owner = {
    interface: node.type === 'interface_declaration',
    record: node.type === 'record_declaration',
  };
  const members: CodeMember[] = [];
  const unread: CodeUnread[] = [];
  if (node.type === 'enum_declaration') return { members, unread };

  const primary = node.namedChildren.find(({ type }) => type === 'parameter_list');
  if (primary) members.push(...primaryMembers(node, primary, owner));

  const found = [...(node.childForFieldName('body')?.namedChildren ?? [])];
  // A loop over what it finds on the way, as conditions can be nested deeper than the stack.
  for (const member of found) {
    if (WRAPPERS.has(member.type)) {
      for (const child of member.namedChildren) found.push(child);
    } else if (UNREAD.has(member.type)) {
      const isPublic = visibilityOf(member, owner) === '+';
      unread.push({ offset: member.startIndex, public: isPublic });
    } else {
      members.push(...membersOf(member, owner));
    }
  }
  return {
    members: members.sort((a, b) => a.offset - b.offset),
    unread: unread.sort((a, b) => a.offset - b.offset),
  };
}

function membersOf(node: SyntaxNode, owner: Owner): CodeMember[] {
  const common = {
    visibility: visibilityOf(node, owner),
    static: hasModifier(node, 'static') || hasModifier(node, 'const'),
    abstract: false,
    partial: hasModifier(node, 'partial'),
  };
  switch (node.type) {
    case 'field_declaration':
    case 'event_field_declaration': {
      const declaration = node.namedChildren.find(({ type }) => type === 'variable_declaration');
      const type = typeText(declaration?.childForFieldName('type'));
      return (declaration?.namedChildren ?? [])
        .filter(({ type: kind }) => kind === 'variable_declarator')
        .flatMap((declarator) => {
          const name = declarator.childForFieldName('name');
          if (!name?.text) return [];
          // `fixed byte Buffer[8]`
          const size = declarator.namedChildren.find(
            ({ type: kind }) => kind === 'bracketed_argument_list',
          );
          return [
            {
              ...common,
              kind: 'attribute' as const,
              name: identifier(name),
              type: type + typeText(size),
              params: [],
              refs: [typeRef(type + typeText(size))],
              offset: name.startIndex,
            },
          ];
        });
    }
    case 'property_declaration':
    case 'event_declaration': {
      const name = node.childForFieldName('name');
      if (!name?.text) return [];
      const type = typeText(node.childForFieldName('type'));
      return [
        {
          ...common,
          kind: 'attribute',
          name: explicitName(node, name),
          type,
          params: [],
          refs: [typeRef(type)],
          offset: name.startIndex,
        },
      ];
    }
    case 'method_declaration':
    case 'constructor_declaration': {
      const name = node.childForFieldName('name');
      if (!name?.text) return [];
      const method = node.type === 'method_declaration';
      const generic = typeParameters(node);
      const returns = method ? typeText(node.childForFieldName('returns')) : '';
      const params = parametersOf(node.childForFieldName('parameters'));
      return [
        {
          ...common,
          abstract:
            method &&
            (hasModifier(node, 'abstract') || (owner.interface && !node.childForFieldName('body'))),
          kind: 'method',
          name: explicitName(node, name) + (generic.length > 0 ? `<${generic.join(', ')}>` : ''),
          type: returns,
          params,
          refs: [returns, ...params.map(({ type }) => type)].map(typeRef),
          ...(generic.length > 0 && { typeParameters: generic }),
          offset: name.startIndex,
        },
      ];
    }
    default:
      return [];
  }
}

/**
 * What the parameters of a type itself declare: the properties of a record, and the constructor of a
 * class or struct.
 */
function primaryMembers(node: SyntaxNode, list: SyntaxNode, owner: Owner): CodeMember[] {
  const common = { visibility: '+', static: false, abstract: false, partial: false } as const;
  const parameters = parametersOf(list);
  if (owner.record) {
    return parameters.map(({ name, type, offset }) => ({
      ...common,
      kind: 'attribute',
      name,
      type,
      params: [],
      refs: [typeRef(type)],
      positional: true,
      offset,
    }));
  }
  const name = node.childForFieldName('name');
  if (!name?.text) return [];
  const constructor = { kind: 'method', name: identifier(name), type: '' } as const;
  const refs = parameters.map(({ type }) => typeRef(type));
  return [{ ...common, ...constructor, params: parameters, refs, offset: list.startIndex }];
}

function parametersOf(list: SyntaxNode | null): (CodeParameter & { offset: number })[] {
  if (!list) return [];
  const parameters = list.namedChildren
    .filter(({ type }) => type === 'parameter')
    .map((parameter) => ({
      name: parameter.childForFieldName('name'),
      type: parameter.childForFieldName('type'),
      modifiers: parameter.namedChildren
        .filter(({ type }) => type === 'modifier')
        .map(({ text }) => text),
    }));
  // The grammar gives `params T[] name` no node of its own: its parts lie in the list.
  parameters.push({
    name: list.childForFieldName('name'),
    type: list.childForFieldName('type'),
    modifiers: ['params'],
  });
  return parameters.flatMap(({ name, type, modifiers }) =>
    name?.text
      ? [
          {
            name: identifier(name),
            type: typeText(type),
            modifiers: modifiers.join(' '),
            offset: name.startIndex,
          },
        ]
      : [],
  );
}

/**
 * The text of a type on one line, without comments. Where the code breaks the line, a space stays
 * only where one is usual.
 */
export function typeText(node: SyntaxNode | null | undefined): string {
  if (!node) return '';
  // Once: every read of `text` copies it out of the source.
  const source = node.text;
  let text = '';
  let end = node.startIndex;
  let previous = '';
  // A loop, as a type can be nested deeper than the stack.
  const open = [node];
  for (let next = open.pop(); next; next = open.pop()) {
    if (next.type === 'comment' || next.type.startsWith('preproc')) continue;
    if (next.childCount > 0) {
      for (let i = next.childCount - 1; i >= 0; i--) open.push(next.child(i)!);
      continue;
    }
    const token = next.text.trim();
    if (!token) continue;
    if (text && next.startIndex > end) {
      const between = source.slice(end - node.startIndex, next.startIndex - node.startIndex);
      const tight = /^[<([.]$/.test(previous) || /^[>)\],.?[]$/.test(token);
      if (!(tight && /[\r\n/]/.test(between))) text += ' ';
    }
    text += token;
    previous = token;
    end = next.endIndex;
  }
  return text;
}

/** `I.Name` for the explicit implementation of a member of an interface. */
function explicitName(node: SyntaxNode, name: SyntaxNode): string {
  const specifier = node.namedChildren.find(({ type }) => type === 'explicit_interface_specifier');
  const prefix = typeText(specifier).replace(/\s*\.$/, '');
  return prefix ? `${prefix}.${identifier(name)}` : identifier(name);
}

function visibilityOf(node: SyntaxNode, owner: Owner): Visibility {
  if (hasModifier(node, 'public')) return '+';
  if (hasModifier(node, 'protected')) return '#';
  if (hasModifier(node, 'internal')) return '~';
  if (hasModifier(node, 'private')) return '-';
  const explicit = node.namedChildren.some(({ type }) => type === 'explicit_interface_specifier');
  return owner.interface && !explicit ? '+' : '-';
}

/** `class` for the verbatim identifier `@class`. */
export const identifier = (node: SyntaxNode): string => node.text.replace(/^@/, '');

export const hasModifier = (node: SyntaxNode, modifier: string): boolean =>
  node.namedChildren.some(({ type, text }) => type === 'modifier' && text === modifier);

export function typeParameters(node: SyntaxNode): string[] {
  const list = node.namedChildren.find(({ type }) => type === 'type_parameter_list');
  return (list?.namedChildren ?? [])
    .filter(({ type }) => type === 'type_parameter')
    .map((parameter) => parameter.childForFieldName('name'))
    .flatMap((name) => (name?.text ? [identifier(name)] : []));
}
