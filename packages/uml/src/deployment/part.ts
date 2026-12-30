import { partLinked } from '@gravionlabs/cartouche-format';
import { deploymentDiagramAnnotations as support } from './annotations';
import { layoutDeploymentDiagram } from './layout';
import type { DeploymentDiagram } from './model';

/**
 * The part of the diagram that `ids` select, to draw it alone, or `undefined` when they name
 * nothing of it: the selected elements and those inside them, with the nodes around them and the
 * relations between the selected ones, and the notes and frames that go with these; see
 * {@link partLinked}. The description is left out, as it speaks of the whole diagram.
 */
export function deploymentDiagramPart(
  diagram: DeploymentDiagram,
  ids: readonly string[],
): DeploymentDiagram | undefined {
  const part = partLinked(support, diagram, ids, {
    elements: diagram.elements,
    lines: diagram.relations,
    places: layoutDeploymentDiagram(diagram).elements,
  });
  if (!part) return undefined;
  const { description: _, annotations: __, ...rest } = diagram;
  return { ...rest, elements: part.elements, relations: part.lines, ...part.annotated };
}
