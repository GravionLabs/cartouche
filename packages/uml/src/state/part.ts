import { partLinked } from '@gravionlabs/cartouche-format';
import { stateDiagramAnnotations as support } from './annotations';
import { layoutStateDiagram } from './layout';
import type { StateDiagram } from './model';

/**
 * The part of the diagram that `ids` select, to draw it alone, or `undefined` when they name
 * nothing of it: the selected states and those inside them, with the states around them and the
 * transitions between the selected ones, and the notes and frames that go with these; see
 * {@link partLinked}. The description is left out, as it speaks of the whole diagram.
 */
export function stateDiagramPart(
  diagram: StateDiagram,
  ids: readonly string[],
): StateDiagram | undefined {
  const part = partLinked(support, diagram, ids, {
    elements: diagram.states,
    lines: diagram.transitions,
    places: layoutStateDiagram(diagram).elements,
  });
  if (!part) return undefined;
  const { description: _, annotations: __, ...rest } = diagram;
  return { ...rest, states: part.elements, transitions: part.lines, ...part.annotated };
}
