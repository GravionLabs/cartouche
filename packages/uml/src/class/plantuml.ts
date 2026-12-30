import {
  code,
  comment,
  frame,
  stereotype,
  text,
  plantUmlAnnotations,
} from '@gravionlabs/cartouche-drawing/plantuml';
import { type Annotation, type Direction, nestingOf } from '@gravionlabs/cartouche-format';
import { classDiagramNameOf } from './annotations';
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

/** PlantUML lays out downwards or to the right only. */
const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'top to bottom direction',
  'bottom-top': 'top to bottom direction',
  'left-right': 'left to right direction',
  'right-left': 'left to right direction',
};

/**
 * The diagram as PlantUML text between `@startuml` and `@enduml`, with the name as title. Classes are
 * named `c0`, `c1`, … and packages `p0`, `p1`, … in the text and labelled with their names. A
 * package stands within the one it lies in.
 *
 * PlantUML cannot show the following, which is written as a comment:
 *
 * - the description of the diagram
 * - the directions `bottom-top` and `right-left`; the layout goes down or to the right instead
 * - the layer and description of a package
 * - `navigable` on another kind than `association`
 * - a `package` that names no package; the class lies outside every package
 * - a `parent` that names no package, or that leads in a circle back to the package itself; the
 *   package lies outside every other
 * - a relation whose `from` or `to` names no class, which would otherwise invent one
 *
 * A note of `annotations` to a class is a `note bottom of`; every other one and every frame is a
 * comment.
 *
 * The values of a class without the stereotype `enumeration` or `enum` are not shown apart from its
 * attributes.
 *
 * Left out without a comment are what only Cartouche uses: ids, positions, sizes, the bends of
 * relations and spacing, and the colors, as the text has no styles. Line breaks within a name or text become spaces.
 */
export function renderClassDiagramPlantUml(diagram: ClassDiagram): string {
  const lines: string[] = [];
  if (diagram.description) lines.push(comment(`description: ${diagram.description}`));
  const { direction } = diagram;
  if (direction === 'bottom-top' || direction === 'right-left') {
    lines.push(comment(`direction: ${direction}`));
  }
  if (direction) lines.push(DIRECTIONS[direction]);

  const aliases = new Map(diagram.classes.map(({ id }, i) => [id, `c${i}`]));
  const packages = new Map(diagram.packages.map(({ id }, i) => [id, `p${i}`]));
  const nesting = nestingOf(diagram.packages);

  const block = (p: Package, indent: string): string[] => {
    const alias = packages.get(p.id)!;
    const notes: string[] = [];
    if (p.parent !== undefined && !nesting.parentOf.has(p.id)) {
      notes.push(`parent of ${alias} not shown: ${p.parent}`);
    }
    if (p.layer) notes.push(`layer of ${alias}: ${p.layer}`);
    if (p.description) notes.push(`description of ${alias}: ${p.description}`);
    return [
      ...notes.map((note) => `${indent}${comment(note)}`),
      `${indent}package "${text(p.name)}" as ${alias} {`,
      ...(nesting.childrenOf.get(p.id) ?? []).flatMap((inner) => block(inner, `${indent}  `)),
      ...diagram.classes
        .filter((c) => c.package === p.id)
        .flatMap((c) => classLines(c, aliases.get(c.id)!, `${indent}  `)),
      `${indent}}`,
    ];
  };
  for (const p of nesting.roots) lines.push(...block(p, ''));
  for (const c of diagram.classes) {
    if (c.package !== undefined && packages.has(c.package)) continue;
    if (c.package !== undefined) {
      lines.push(comment(`unknown package of ${aliases.get(c.id)}: ${c.package}`));
    }
    lines.push(...classLines(c, aliases.get(c.id)!, ''));
  }

  for (const relation of diagram.relations) {
    const from = aliases.get(relation.from);
    const to = aliases.get(relation.to);
    if (!from || !to) {
      lines.push(
        comment(`${relation.kind} from ${relation.from} to ${relation.to}: unknown class`),
      );
      continue;
    }
    if (relation.navigable && relation.kind !== 'association') {
      lines.push(comment(`navigable of the ${relation.kind} below: ${relation.navigable}`));
    }
    lines.push(relationLine(relation, from, to));
  }
  for (const c of diagram.classes) {
    for (const note of c.notes ?? []) {
      lines.push(`note bottom of ${aliases.get(c.id)} : ${text(note)}`);
    }
  }
  const commented: Annotation[] = [];
  for (const annotation of diagram.annotations ?? []) {
    const alias = annotation.type === 'note' ? aliases.get(annotation.to ?? '') : undefined;
    if (annotation.type === 'note' && alias) {
      lines.push(`note bottom of ${alias} : ${text(annotation.text)}`);
    } else commented.push(annotation);
  }
  lines.push(...plantUmlAnnotations(commented, classDiagramNameOf(diagram)));
  return frame(diagram.name, lines);
}

function classLines(c: Class, alias: string, indent: string): string[] {
  const head = [
    `${indent}${c.abstract ? 'abstract ' : ''}class "${className(c.name)}" as ${alias}`,
    ...(c.stereotype ? [stereotype(c.stereotype)] : []),
  ].join(' ');
  const body = [
    // A colon would make an attribute of a value.
    ...(c.values ?? []).map((value) => `{field} ${coded(value, /:/g)}`),
    ...c.attributes.map(attributeLine),
    ...c.methods.map(methodLine),
  ];
  if (body.length === 0) return [head];
  return [`${head} {`, ...body.map((line) => `${indent}  ${line}`), `${indent}}`];
}

/**
 * PlantUML takes a `<…>` at the end of the name of a class for a generic parameter and shows it in a
 * box of its own, which cuts a code in two. A space after it prevents that.
 */
function className(name: string): string {
  const written = text(name);
  return written.endsWith('>') ? `${written} ` : written;
}

/** `{field}` keeps a name with parentheses from being read as a method. */
function attributeLine(attribute: Attribute): string {
  const { visibility, name, type } = attribute;
  const mark = attribute.static ? '{static} ' : '';
  // The first colon of a field ends its name.
  return `{field} ${mark}${visibility}${coded(name, /:/g)}${type && ` : ${text(type)}`}`;
}

function methodLine(method: Method): string {
  const { visibility, name, params, returns } = method;
  const marks = `${method.static ? '{static} ' : ''}${method.abstract ? '{abstract} ' : ''}`;
  // The first parenthesis ends the name, and the one that closes it ends the parameters.
  const inside = params && (balanced(params) ? text(params) : coded(params, /[()]/g));
  const signature = `${coded(name, /\(/g)}(${inside})`;
  return `{method} ${marks}${visibility}${signature}${returns && ` : ${text(returns)}`}`;
}

/** The text with these characters as codes too, where they would be read as the end of a part. */
function coded(value: string, characters: RegExp): string {
  return text(value).replace(characters, code);
}

/** Whether every parenthesis of the value is closed, and none closes what was not opened. */
function balanced(value: string): boolean {
  let depth = 0;
  for (const c of value) {
    if (c === '(') depth++;
    else if (c === ')' && --depth < 0) return false;
  }
  return depth === 0;
}

function relationLine(
  { kind, navigable, label, multiplicity }: Relation,
  from: string,
  to: string,
): string {
  const arrow = kind === 'association' && navigable ? NAVIGABLE_ARROWS[navigable] : ARROWS[kind];
  const end = (value: string | undefined) => (value ? `"${text(value)}"` : undefined);
  const line = [from, end(multiplicity?.from), arrow, end(multiplicity?.to), to]
    .filter(Boolean)
    .join(' ');
  return label ? `${line} : ${text(label)}` : line;
}
