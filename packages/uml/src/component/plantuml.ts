import {
  comment,
  frame,
  stereotype,
  text,
  plantUmlAnnotations,
} from '@gravionlabs/cartouche-drawing/plantuml';
import { type Direction, nestingOf } from '@gravionlabs/cartouche-format';
import { componentDiagramNameOf } from './annotations';
import type { ComponentDiagram, ComponentElement, ComponentRelationKind } from './model';

/** PlantUML lays out downwards or to the right only. */
const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'top to bottom direction',
  'bottom-top': 'top to bottom direction',
  'left-right': 'left to right direction',
  'right-left': 'left to right direction',
};

/** `--(` ends in the half circle of a required interface. */
const ARROWS: Record<ComponentRelationKind, string> = {
  provides: '--',
  requires: '--(',
  'depends-on': '..>',
};

/**
 * The diagram as PlantUML text between `@startuml` and `@enduml`, with the name as title. Elements are
 * named `n0`, `n1`, … in the text and labelled with their names. A component or package that others
 * lie in is a block around them. A package with nothing inside is written as a `folder`, which looks
 * the same: PlantUML would show the name in the text of an empty package as its heading.
 *
 * PlantUML cannot show the following, which is written as a comment:
 *
 * - the description of the diagram and of an element
 * - the directions `bottom-top` and `right-left`; the layout goes down or to the right instead
 * - a `parent` that names no element or an interface, or that leads in a circle back to the element
 *   itself; the element lies outside every block
 * - a relation whose `from` or `to` names no element, which would otherwise invent one
 *
 * Left out without a comment are what only Cartouche uses: ids, positions and spacing, and the
 * colors, as the text has no styles. Line breaks within a name or text become spaces. A stereotype
 * with a character that is written as a code stands between `<<` and `>>` instead of «».
 */
export function renderComponentDiagramPlantUml(diagram: ComponentDiagram): string {
  const { elements, relations, direction } = diagram;
  const lines: string[] = [];
  if (diagram.description) lines.push(comment(`description: ${diagram.description}`));
  if (direction === 'bottom-top' || direction === 'right-left') {
    lines.push(comment(`direction: ${direction}`));
  }
  if (direction) lines.push(DIRECTIONS[direction]);

  const aliases = new Map(elements.map(({ id }, i) => [id, `n${i}`]));
  const byId = new Map(elements.map((element) => [element.id, element]));
  // Nothing lies in an interface, so such a `parent` is none.
  const nesting = nestingOf(
    elements.map((element) =>
      element.parent !== undefined && byId.get(element.parent)?.type === 'interface'
        ? { ...element, parent: undefined }
        : element,
    ),
  );

  const block = (element: ComponentElement, indent: string): string[] => {
    const alias = aliases.get(element.id)!;
    const children = nesting.childrenOf.get(element.id) ?? [];
    const own: string[] = [];
    if (element.parent !== undefined && !nesting.parentOf.has(element.id)) {
      own.push(`${indent}${comment(`parent of ${alias} not shown: ${element.parent}`)}`);
    }
    if (element.description) {
      own.push(`${indent}${comment(`description of ${alias}: ${element.description}`)}`);
    }
    const keyword = element.type === 'package' && children.length === 0 ? 'folder' : element.type;
    const marked = element.type === 'component' ? element.stereotype?.trim() : undefined;
    const head = `${indent}${keyword} "${text(element.name)}" as ${alias}${
      marked ? ` ${stereotype(marked)}` : ''
    }`;
    if (children.length === 0) return [...own, head];
    return [
      ...own,
      `${head} {`,
      ...children.flatMap(({ id }) => block(byId.get(id)!, `${indent}  `)),
      `${indent}}`,
    ];
  };
  lines.push(...nesting.roots.flatMap(({ id }) => block(byId.get(id)!, '')));

  // After all elements, so that none is made anew within a block by a relation that names it.
  for (const relation of relations) {
    const { kind } = relation;
    const from = aliases.get(relation.from);
    const to = aliases.get(relation.to);
    const label = relation.label?.trim();
    if (!from || !to) {
      const ends = `from ${relation.from} to ${relation.to}`;
      lines.push(comment(`${kind} ${ends}${label ? ` with ${label}` : ''}: unknown element`));
      continue;
    }
    lines.push(`${from} ${ARROWS[kind]} ${to}${label ? ` : ${text(label)}` : ''}`);
  }
  lines.push(...plantUmlAnnotations(diagram.annotations, componentDiagramNameOf(diagram)));
  return frame(diagram.name, lines);
}
