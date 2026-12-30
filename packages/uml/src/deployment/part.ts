import { partAnnotations, partNested } from '@gravionlabs/cartouche-format';
import { layoutDeploymentDiagram } from './layout';
import type { DeploymentDiagram } from './model';

/**
 * The part of the diagram that `ids` select, to draw it alone, or `undefined` when they name no
 * element: the selected elements and those inside them, with the elements around them and the
 * relations between the selected ones; see {@link partNested}. So do the notes that lead to one of
 * them, and the frames around them; see {@link partAnnotations}. The description is left out, as it
 * speaks of the whole diagram.
 */
export function deploymentDiagramPart(
  diagram: DeploymentDiagram,
  ids: readonly string[],
): DeploymentDiagram | undefined {
  const layout = layoutDeploymentDiagram(diagram);
  const part = partNested(diagram.elements, layout.elements, ids);
  if (!part) return undefined;
  const relations = diagram.relations.filter(
    (r) => part.selected.has(r.from) && part.selected.has(r.to),
  );
  const inPart = new Set([...part.elements, ...relations].map(({ id }) => id));
  const annotations = partAnnotations(diagram, inPart, layout.elements);
  const { description: _, annotations: __, ...rest } = diagram;
  return {
    ...rest,
    elements: part.elements,
    relations,
    ...(annotations && { annotations }),
  };
}
