import { partLinked } from '@gravionlabs/cartouche-format';
import { componentDiagramAnnotations as support } from './annotations';
import { layoutComponentDiagram } from './layout';
import type { ComponentDiagram } from './model';

/**
 * The part of the diagram that `ids` select, to draw it alone, or `undefined` when they name
 * nothing of it: the selected elements and those inside them, with the elements around them and the
 * relations between the selected ones, and the notes and frames that go with these; see
 * {@link partLinked}. The description is left out, as it speaks of the whole diagram.
 */
export function componentDiagramPart(
  diagram: ComponentDiagram,
  ids: readonly string[],
): ComponentDiagram | undefined {
  const part = partLinked(support, diagram, ids, {
    elements: diagram.elements,
    lines: diagram.relations,
    places: layoutComponentDiagram(diagram).elements,
  });
  if (!part) return undefined;
  const { description: _, annotations: __, ...rest } = diagram;
  return { ...rest, elements: part.elements, relations: part.lines, ...part.annotated };
}
