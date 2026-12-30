import {
  comment,
  frame,
  stereotype,
  text,
  plantUmlAnnotations,
} from '@gravionlabs/cartouche-drawing/plantuml';
import type { Direction } from '@gravionlabs/cartouche-format';
import { useCaseDiagramNameOf } from './annotations';
import type { UseCaseDiagram, UseCaseElement, UseCaseRelationKind } from './model';
import { systemsOf } from './systems';

/** PlantUML lays out downwards or to the right only. */
const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'top to bottom direction',
  'bottom-top': 'top to bottom direction',
  'left-right': 'left to right direction',
  'right-left': 'left to right direction',
};

/** The line of each kind, and the text on it before the `label`. */
const LINES: Record<UseCaseRelationKind, { readonly arrow: string; readonly text: string }> = {
  association: { arrow: '--', text: '' },
  include: { arrow: '..>', text: '<<include>>' },
  extend: { arrow: '..>', text: '<<extend>>' },
  generalization: { arrow: '--|>', text: '' },
};

/** The keyword of PlantUML for each type of element. */
const KEYWORDS: Record<UseCaseElement['type'], string> = {
  'use-case': 'usecase',
  actor: 'actor',
  system: 'rectangle',
};

/**
 * The diagram as PlantUML text between `@startuml` and `@enduml`, with the name as title. Elements are
 * named `n0`, `n1`, … in the text and labelled with their names. A system is a `rectangle` around its
 * use cases.
 *
 * PlantUML cannot show the following, which is written as a comment:
 *
 * - the description of the diagram and of an element
 * - the directions `bottom-top` and `right-left`; the layout goes down or to the right instead
 * - a `parent` that is not the id of a system, or one of an actor or a system; the element lies
 *   outside every system
 * - a relation whose `from` or `to` names no element, which would otherwise invent one
 * - a relation between a system and a use case in it
 *
 * Left out without a comment are what only Cartouche uses: ids, positions and spacing, and the
 * colors, as the text has no styles. Line breaks within a name or text become spaces. A stereotype
 * with a character that is written as a code stands between `<<` and `>>` instead of «».
 */
export function renderUseCaseDiagramPlantUml(diagram: UseCaseDiagram): string {
  const { elements, relations, direction } = diagram;
  const lines: string[] = [];
  if (diagram.description) lines.push(comment(`description: ${diagram.description}`));
  if (direction === 'bottom-top' || direction === 'right-left') {
    lines.push(comment(`direction: ${direction}`));
  }
  if (direction) lines.push(DIRECTIONS[direction]);

  const aliases = new Map(elements.map(({ id }, i) => [id, `n${i}`]));
  const byId = new Map(elements.map((element) => [element.id, element]));
  const systems = systemsOf(elements);
  const inSystem = new Set([...systems.values()].flat());

  const block = (element: UseCaseElement, indent: string): string[] => {
    const alias = aliases.get(element.id)!;
    const own: string[] = [];
    if (element.parent !== undefined && !inSystem.has(element)) {
      own.push(`${indent}${comment(`parent of ${alias} not shown: ${element.parent}`)}`);
    }
    if (element.description) {
      own.push(`${indent}${comment(`description of ${alias}: ${element.description}`)}`);
    }
    const marked = element.type === 'actor' ? element.stereotype?.trim() : undefined;
    const head = `${indent}${KEYWORDS[element.type]} "${text(element.name)}" as ${alias}${
      marked ? ` ${stereotype(marked)}` : ''
    }`;
    const inside = systems.get(element) ?? [];
    if (inside.length === 0) return [...own, head];
    return [
      ...own,
      `${head} {`,
      ...inside.flatMap((useCase) => block(useCase, `${indent}  `)),
      `${indent}}`,
    ];
  };
  lines.push(
    ...elements
      .filter((element) => !inSystem.has(element))
      .flatMap((element) => block(element, '')),
  );

  /** Whether the one is a system and the other a use case in it. */
  const holds = (system: UseCaseElement, useCase: UseCaseElement) =>
    systems.get(system)?.includes(useCase) ?? false;

  // After all elements, so that none is made anew within a system by a relation that names it.
  for (const relation of relations) {
    const { kind } = relation;
    const source = byId.get(relation.from);
    const target = byId.get(relation.to);
    const label = relation.label?.trim();
    const problem =
      !source || !target
        ? 'unknown element'
        : holds(source, target) || holds(target, source)
          ? 'one of its ends lies in the other'
          : undefined;
    if (problem !== undefined) {
      const ends = `from ${relation.from} to ${relation.to}`;
      lines.push(comment(`${kind} ${ends}${label ? ` with ${label}` : ''}: ${problem}`));
      continue;
    }
    const { arrow, text: fixed } = LINES[kind];
    const shown = [fixed, label ? text(label) : ''].filter(Boolean).join(' ');
    const from = aliases.get(relation.from)!;
    const to = aliases.get(relation.to)!;
    lines.push(`${from} ${arrow} ${to}${shown && ` : ${shown}`}`);
  }
  lines.push(...plantUmlAnnotations(diagram.annotations, useCaseDiagramNameOf(diagram)));
  return frame(diagram.name, lines);
}
