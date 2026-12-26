import { partNested } from '@gravionlabs/cartouche-format';
import { layoutUseCaseDiagram } from './layout';
import type { UseCaseDiagram } from './model';
import { inSystems } from './systems';

/**
 * The part of the diagram that `ids` select, to draw it alone, or `undefined` when they name no
 * element: the selected elements and the use cases in a selected system, with the systems around
 * them and the relations between the selected ones; see {@link partNested}. The description is left
 * out, as it speaks of the whole diagram.
 */
export function useCaseDiagramPart(
  diagram: UseCaseDiagram,
  ids: readonly string[],
): UseCaseDiagram | undefined {
  const part = partNested(inSystems(diagram.elements), layoutUseCaseDiagram(diagram).elements, ids);
  if (!part) return undefined;
  const { description: _, ...rest } = diagram;
  return {
    ...rest,
    elements: part.elements,
    relations: diagram.relations.filter(
      (r) => part.selected.has(r.from) && part.selected.has(r.to),
    ),
  };
}
