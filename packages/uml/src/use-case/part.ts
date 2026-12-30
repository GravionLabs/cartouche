import { partLinked } from '@gravionlabs/cartouche-format';
import { useCaseDiagramAnnotations as support } from './annotations';
import { layoutUseCaseDiagram } from './layout';
import type { UseCaseDiagram } from './model';
import { inSystems } from './systems';

/**
 * The part of the diagram that `ids` select, to draw it alone, or `undefined` when they name
 * nothing of it: the selected elements and the use cases in a selected system, with the systems
 * around them and the relations between the selected ones, and the notes and frames that go with
 * these; see {@link partLinked}. The description is left out, as it speaks of the whole diagram.
 */
export function useCaseDiagramPart(
  diagram: UseCaseDiagram,
  ids: readonly string[],
): UseCaseDiagram | undefined {
  const part = partLinked(support, diagram, ids, {
    elements: inSystems(diagram.elements),
    lines: diagram.relations,
    places: layoutUseCaseDiagram(diagram).elements,
  });
  if (!part) return undefined;
  const { description: _, annotations: __, ...rest } = diagram;
  return { ...rest, elements: part.elements, relations: part.lines, ...part.annotated };
}
