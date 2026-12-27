import { partNested } from '@gravionlabs/cartouche-format';
import { layoutDeploymentDiagram } from './layout';
import type { DeploymentDiagram } from './model';

/**
 * The part of the diagram that `ids` select, to draw it alone, or `undefined` when they name no
 * element: the selected elements and those inside them, with the elements around them and the
 * relations between the selected ones; see {@link partNested}. The description is left out, as it
 * speaks of the whole diagram.
 */
export function deploymentDiagramPart(
  diagram: DeploymentDiagram,
  ids: readonly string[],
): DeploymentDiagram | undefined {
  const part = partNested(diagram.elements, layoutDeploymentDiagram(diagram).elements, ids);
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
