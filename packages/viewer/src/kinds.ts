// The kinds of this program: registered once, here (ADR 0001).

import { createKindRegistry, type KindRegistry, type Point } from '@gravionlabs/cartouche-format';
import {
  classDiagramKind,
  type ClassDiagram,
  drawClassRelations,
  layoutClassDiagram,
  sequenceDiagramKind,
} from '@gravionlabs/cartouche-uml';

export const kindRegistry: KindRegistry = createKindRegistry([
  classDiagramKind,
  sequenceDiagramKind,
]);

/**
 * The elements that are drawn as a line, with that line: a rectangle of the layout says too little
 * about where to click them. The model was made by the kind of this id.
 */
export function drawnLines(kind: string, model: unknown): ReadonlyMap<string, readonly Point[]> {
  if (kind !== classDiagramKind.id) return new Map();
  const diagram = model as ClassDiagram;
  const { relations } = drawClassRelations(diagram, layoutClassDiagram(diagram));
  return new Map(relations.map(({ relation, points }) => [relation.id, points]));
}
