import {
  comment,
  frame,
  stereotype,
  text,
  plantUmlAnnotations,
} from '@gravionlabs/cartouche-drawing/plantuml';
import type { Direction } from '@gravionlabs/cartouche-format';
import { c4DiagramNameOf } from './annotations';
import type { C4Diagram, C4Element, C4Relation } from './model';
import { nestingOf } from './nesting';

/** PlantUML lays out downwards or to the right only. */
const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'top to bottom direction',
  'bottom-top': 'top to bottom direction',
  'left-right': 'left to right direction',
  'right-left': 'left to right direction',
};

/**
 * The diagram as PlantUML text between `@startuml` and `@enduml`, with the name as title. It uses
 * elements of plain PlantUML with a stereotype and includes no library. Elements are named `n0`,
 * `n1`, … in the text. docs/specs/c4-diagram-format.md says how each is shown, what is written as a
 * comment and what is left out.
 */
export function renderC4DiagramPlantUml(diagram: C4Diagram): string {
  const { elements, relations, direction } = diagram;
  const lines: string[] = [];
  if (diagram.description) lines.push(comment(`description: ${diagram.description}`));
  if (direction === 'bottom-top' || direction === 'right-left') {
    lines.push(comment(`direction: ${direction}`));
  }
  if (direction) lines.push(DIRECTIONS[direction]);

  const aliases = new Map(elements.map(({ id }, i) => [id, `n${i}`]));
  const nesting = nestingOf(elements);
  // The elements of the nesting have no `parent` that is no boundary, so it is read from these.
  const parents = new Map(elements.map(({ id, parent }) => [id, parent]));

  const block = (element: C4Element, indent: string): string[] => {
    const alias = aliases.get(element.id)!;
    const children = nesting.childrenOf.get(element.id) ?? [];
    const own: string[] = [];
    const parent = parents.get(element.id);
    if (parent !== undefined && !nesting.parentOf.has(element.id)) {
      own.push(`${indent}${comment(`parent of ${alias} not shown: ${parent}`)}`);
    }
    if (element.description) {
      own.push(`${indent}${comment(`description of ${alias}: ${element.description}`)}`);
    }
    const head = `${indent}${keywordOf(element)} "${text(element.name)}" as ${alias} ${markOf(element)}`;
    if (children.length === 0) return [...own, head];
    return [
      ...own,
      `${head} {`,
      ...children.flatMap((child) => block(child, `${indent}  `)),
      `${indent}}`,
    ];
  };
  lines.push(...nesting.roots.flatMap((element) => block(element, '')));

  // After all elements, so that none is made anew within a block by a relation that names it.
  for (const relation of relations) {
    const from = aliases.get(relation.from);
    const to = aliases.get(relation.to);
    if (from === undefined || to === undefined) {
      const said = relation.text?.trim();
      const how = relation.technology?.trim();
      lines.push(
        comment(
          `relation from ${relation.from} to ${relation.to}` +
            `${said ? ` with ${said}` : ''}${how ? ` [${how}]` : ''}: unknown element`,
        ),
      );
      continue;
    }
    const label = labelOf(relation);
    lines.push(`${from} --> ${to}${label && ` : ${label}`}`);
  }
  lines.push(...plantUmlAnnotations(diagram.annotations, c4DiagramNameOf(diagram)));
  return frame(diagram.name, lines);
}

/** A person is an actor, a database and a queue have a shape of their own, all else is a box. */
function keywordOf({ type, shape }: C4Element): string {
  if (type === 'person') return 'actor';
  return shape ?? 'rectangle';
}

/**
 * The stereotype: whether the element is external, its type and its technology. PlantUML loses a `>`
 * of one that ends with a code, as that of `C#` does, so a space follows such a code.
 */
function markOf({ type, external, technology }: C4Element): string {
  const how = technology?.trim();
  const marked = stereotype(`${external ? 'external ' : ''}${type}${how ? `: ${how}` : ''}`);
  return marked.replace(/>>>$/, '> >>');
}

/**
 * The text and, on a line of its own, the technology in brackets; `\n` breaks a line in PlantUML.
 * PlantUML drops brackets around a whole label, so without a text they are written as codes.
 */
function labelOf({ text: what, technology }: C4Relation): string {
  const said = what?.trim() ? text(what) : '';
  const how = technology?.trim();
  if (!how) return said;
  return said ? `${said}\\n[${text(how)}]` : `<U+005B>${text(how)}<U+005D>`;
}
