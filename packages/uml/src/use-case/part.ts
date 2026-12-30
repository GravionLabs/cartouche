import { framedIds, partAnnotations, partNested } from '@gravionlabs/cartouche-format';
import { useCaseDiagramAnnotations as support } from './annotations';
import { layoutUseCaseDiagram } from './layout';
import type { UseCaseDiagram } from './model';
import { inSystems } from './systems';

/**
 * The part of the diagram that `ids` select, to draw it alone, or `undefined` when they name nothing
 * of it: the selected elements and the use cases in a selected system, with the systems around them
 * and the relations between the selected ones; see {@link partNested}. Notes and frames go with the
 * selected elements, see {@link partAnnotations}. The description is left out, as it speaks of the
 * whole diagram.
 */
export function useCaseDiagramPart(
  diagram: UseCaseDiagram,
  ids: readonly string[],
): UseCaseDiagram | undefined {
  const layout = layoutUseCaseDiagram(diagram);
  const part = partNested(
    inSystems(diagram.elements),
    layout.elements,
    framedIds(support, diagram, ids),
  );
  const elements = part?.elements ?? [];
  const relations = diagram.relations.filter(
    (r) => part?.selected.has(r.from) && part.selected.has(r.to),
  );
  const annotations = partAnnotations(support, diagram, {
    selected: ids,
    taken: [...(part?.selected ?? []), ...relations.map(({ id }) => id)],
    places: layout.elements,
  });
  if (elements.length === 0 && annotations.length === 0) return undefined;
  const { description: _, annotations: __, ...rest } = diagram;
  return {
    ...rest,
    elements,
    relations,
    ...(annotations.length > 0 && { annotations }),
  };
}
