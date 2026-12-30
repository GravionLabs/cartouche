import {
  comment,
  frame,
  stereotype,
  text,
  plantUmlAnnotations,
} from '@gravionlabs/cartouche-drawing/plantuml';
import { type Direction, nestingOf } from '@gravionlabs/cartouche-format';
import { deploymentDiagramNameOf } from './annotations';
import type { DeploymentDiagram, DeploymentElement, DeploymentRelationKind } from './model';
import { mayLieIn } from './rules';

/** PlantUML lays out downwards or to the right only. */
const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'top to bottom direction',
  'bottom-top': 'top to bottom direction',
  'left-right': 'left to right direction',
  'right-left': 'left to right direction',
};

/** A communication path has no direction. */
const ARROWS: Record<DeploymentRelationKind, string> = {
  'communication-path': '--',
  'depends-on': '..>',
};

/**
 * The diagram as PlantUML text between `@startuml` and `@enduml`, with the name as title. Elements are
 * named `n0`, `n1`, … in the text and labelled with their names. A node that others lie in is a block
 * around them. docs/specs/deployment-diagram-format.md says what PlantUML cannot show, which is
 * written as a comment, and what this text leaves out.
 */
export function renderDeploymentDiagramPlantUml(diagram: DeploymentDiagram): string {
  const { elements, relations, direction } = diagram;
  const lines: string[] = [];
  if (diagram.description) lines.push(comment(`description: ${diagram.description}`));
  if (direction === 'bottom-top' || direction === 'right-left') {
    lines.push(comment(`direction: ${direction}`));
  }
  if (direction) lines.push(DIRECTIONS[direction]);

  const aliases = new Map(elements.map(({ id }, i) => [id, `n${i}`]));
  const byId = new Map(elements.map((element) => [element.id, element]));
  // Nothing lies in an artifact, so such a `parent` is none.
  const nesting = nestingOf(
    elements.map((element) => {
      const parent = element.parent === undefined ? undefined : byId.get(element.parent);
      return parent && !mayLieIn(element.type, parent.type)
        ? { ...element, parent: undefined }
        : element;
    }),
  );

  const block = (element: DeploymentElement, indent: string): string[] => {
    const alias = aliases.get(element.id)!;
    const children = nesting.childrenOf.get(element.id) ?? [];
    const own: string[] = [];
    if (element.parent !== undefined && !nesting.parentOf.has(element.id)) {
      own.push(`${indent}${comment(`parent of ${alias} not shown: ${element.parent}`)}`);
    }
    if (element.description) {
      own.push(`${indent}${comment(`description of ${alias}: ${element.description}`)}`);
    }
    const marked = element.type === 'node' ? element.stereotype?.trim() : undefined;
    const head = `${indent}${element.type} "${text(element.name)}" as ${alias}${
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
  lines.push(...plantUmlAnnotations(diagram.annotations, deploymentDiagramNameOf(diagram)));
  return frame(diagram.name, lines);
}
