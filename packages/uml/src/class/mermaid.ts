import { alternativeText } from '@gravionlabs/cartouche-drawing';
import {
  accessibility,
  escape,
  text,
  mermaidAnnotations,
} from '@gravionlabs/cartouche-drawing/mermaid';
import { type Annotation, type Direction, nestingOf } from '@gravionlabs/cartouche-format';
import { classDiagramNameOf } from './annotations';
import { describeClassDiagram } from './describe';
import type {
  Attribute,
  Class,
  ClassDiagram,
  Method,
  Navigability,
  Package,
  Relation,
  RelationKind,
} from './model';

/** The arrow of each kind, written between `from` and `to`. */
const ARROWS: Record<RelationKind, string> = {
  association: '--',
  dependency: '..>',
  inheritance: '--|>',
  aggregation: 'o--',
  composition: '*--',
  realization: '..|>',
};

/** The arrow of an association that says which ends are navigable. */
const NAVIGABLE_ARROWS: Record<Navigability, string> = { to: '-->', from: '<--', both: '<-->' };

const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'TB',
  'bottom-top': 'BT',
  'left-right': 'LR',
  'right-left': 'RL',
};

/**
 * The diagram as a Mermaid `classDiagram`. Classes are named `c0`, `c1`, … and packages `p0`, `p1`, …
 * in the text and labelled with their names. A package is a namespace, within that of the package it
 * lies in; its label needs Mermaid 11.15 or later.
 *
 * The name of the diagram is its `accTitle`; the description and a sentence on what is drawn are its
 * `accDescr`.
 *
 * Mermaid cannot express, or this text leaves out:
 *
 * - the ids of elements
 * - values as such, which are members without a visibility; only those of a class with the
 *   stereotype `enumeration` or `enum` are read back as values
 * - positions, sizes, the bends of relations, spacing and colors
 * - the layer and description of a package, and a package without classes in it or in a
 *   package inside it
 * - `abstract` as a style of the name; it is written as the annotation `abstract`, after the
 *   stereotype, and Mermaid may draw both as one annotation
 * - both `static` and `abstract` on one method: Mermaid takes one mark per member, so it gets `$`,
 *   the mark of `static`, only
 * - `navigable` on another kind than `association`
 * - a relation whose `from` or `to` names no class, which would otherwise invent one
 * - line breaks within a name or text, which become spaces
 *
 * A note to a class is a `note for`; every other note and every frame of `annotations` is a comment.
 *
 * A `package` that names no package leaves the class outside every namespace. So does a `parent` that
 * names no package, or that leads in a circle back to the package itself, which a comment says.
 */
export function renderClassDiagramMermaid(diagram: ClassDiagram): string {
  const lines = ['classDiagram'];
  if (diagram.direction) lines.push(`  direction ${DIRECTIONS[diagram.direction]}`);

  const aliases = new Map(diagram.classes.map(({ id }, i) => [id, `c${i}`]));
  const packageAliases = new Map(diagram.packages.map(({ id }, i) => [id, `p${i}`]));
  const nesting = nestingOf(diagram.packages);

  const namespace = (p: Package, indent: string): string[] => {
    const body = [
      ...(nesting.childrenOf.get(p.id) ?? []).flatMap((inner) => namespace(inner, `${indent}  `)),
      ...diagram.classes
        .filter((c) => c.package === p.id)
        .flatMap((c) => classLines(c, aliases.get(c.id)!, `${indent}  `)),
    ];
    // Mermaid refuses an empty namespace.
    if (body.length === 0) return [];
    const alias = packageAliases.get(p.id)!;
    return [
      ...(p.parent !== undefined && !nesting.parentOf.has(p.id)
        ? [`${indent}%% parent of ${alias} not shown: ${text(p.parent)}`]
        : []),
      `${indent}namespace ${alias}["${text(p.name)}"] {`,
      ...body,
      `${indent}}`,
    ];
  };

  for (const p of nesting.roots) lines.push(...namespace(p, '  '));
  for (const c of diagram.classes) {
    if (c.package !== undefined && packageAliases.has(c.package)) continue;
    lines.push(...classLines(c, aliases.get(c.id)!, '  '));
  }

  for (const relation of diagram.relations) {
    const from = aliases.get(relation.from);
    const to = aliases.get(relation.to);
    if (from && to) lines.push(`  ${relationLine(relation, from, to)}`);
  }
  for (const c of diagram.classes) {
    for (const note of c.notes ?? []) {
      lines.push(`  note for ${aliases.get(c.id)} "${text(note)}"`);
    }
  }
  const commented: Annotation[] = [];
  for (const annotation of diagram.annotations ?? []) {
    const alias = annotation.type === 'note' ? aliases.get(annotation.to ?? '') : undefined;
    if (annotation.type === 'note' && alias) {
      lines.push(`  note for ${alias} "${text(annotation.text.trim()) || '#160;'}"`);
    } else commented.push(annotation);
  }
  // Mermaid refuses a diagram without a statement.
  if (lines.length === 1) lines.push(`  direction ${DIRECTIONS['top-bottom']}`);
  lines.push(...mermaidAnnotations(commented, classDiagramNameOf(diagram)));
  const alternative = alternativeText(diagram, describeClassDiagram(diagram));
  lines.splice(1, 0, ...accessibility(diagram.name, alternative));
  return `${lines.join('\n')}\n`;
}

function classLines(c: Class, alias: string, indent: string): string[] {
  const annotations = [c.stereotype && member(c.stereotype), c.abstract && 'abstract'].filter(
    Boolean,
  );
  const body = [
    ...(annotations.length > 0 ? [`<<${annotations.join(', ')}>>`] : []),
    ...(c.values ?? []).map(valueLine),
    ...c.attributes.map(attributeLine),
    ...c.methods.map(methodLine),
  ];
  const head = `${indent}class ${alias}["${text(c.name)}"]`;
  if (body.length === 0) return [head];
  return [`${head} {`, ...body.map((line) => `${indent}  ${line}`), `${indent}}`];
}

/** `$` marks a static member. */
function attributeLine(attribute: Attribute): string {
  const { visibility, name, type } = attribute;
  // Without a type, a space in a name would be read as `Type name`.
  const body = type
    ? `${attributeName(name)} : ${member(type)}`
    : attributeName(name).replace(/ /g, '#32;');
  return `${visibility}${body}${attribute.static ? '$' : ''}`;
}

/** `*` marks an abstract method; a method has one mark at most. */
function methodLine(method: Method): string {
  const { visibility, name, params, returns } = method;
  const mark = method.static ? '$' : method.abstract ? '*' : '';
  return `${visibility}${member(name)}(${member(params)})${returns && ` ${member(returns)}`}${mark}`;
}

function relationLine(
  { kind, navigable, label, multiplicity }: Relation,
  from: string,
  to: string,
): string {
  const arrow = kind === 'association' && navigable ? NAVIGABLE_ARROWS[navigable] : ARROWS[kind];
  // `*` stays in a multiplicity such as `0..*`, where Mermaid shows it as written.
  const end = (value: string | undefined) =>
    value ? `"${escape(value, /[#&<>"'`\\~$%{}()[\];:|]/g)}"` : undefined;
  const line = [from, end(multiplicity?.from), arrow, end(multiplicity?.to), to]
    .filter(Boolean)
    .join(' ');
  return label ? `${line} : ${text(label)}` : line;
}

/**
 * A value of an enumeration: a member without a visibility. A space would make it `Type name`, and
 * a sign at its start a visibility.
 */
function valueLine(value: string): string {
  return attributeName(value)
    .replace(/ /g, '#32;')
    .replace(/^[+-]/, (sign) => `#${sign.charCodeAt(0)};`);
}

/** `=` would start a default value. */
function attributeName(value: string): string {
  return member(value).replace(/=/g, '#61;');
}

/**
 * A part of a member. `[]` is harmless there; `(`, `)` would turn an attribute into a method, `~`,
 * `*`, `$` mean generics and classifiers, `_` is Markdown, and after a `:` Mermaid may take the `;`
 * from the end of a line with `style` or `classDef`, which breaks the last entity code.
 */
function member(value: string): string {
  return escape(value, /[#&<>"'`\\~*_$%{}();:]/g);
}
