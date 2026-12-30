import { framedIds, partAnnotations, partNested } from '@gravionlabs/cartouche-format';
import { deploymentDiagramAnnotations as support } from './annotations';
import { layoutDeploymentDiagram } from './layout';
import type { DeploymentDiagram } from './model';

/**
 * The part of the diagram that `ids` select, to draw it alone, or `undefined` when they name nothing
 * of it: the selected elements and those inside them, with the elements around them
 * and the relations between the selected ones; see {@link partNested}. Notes and frames go with the
 * selected elements, see {@link partAnnotations}. The description is left out, as it speaks of the
 * whole diagram.
 */
export function deploymentDiagramPart(
  diagram: DeploymentDiagram,
  ids: readonly string[],
): DeploymentDiagram | undefined {
  const layout = layoutDeploymentDiagram(diagram);
  const part = partNested(diagram.elements, layout.elements, framedIds(support, diagram, ids));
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
