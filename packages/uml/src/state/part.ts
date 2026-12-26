import { partNested } from '@gravionlabs/cartouche-format';
import { layoutStateDiagram } from './layout';
import type { StateDiagram } from './model';

/**
 * The part of the diagram that `ids` select, to draw it alone, or `undefined` when they name no
 * state: the selected states and those inside them, with the states around them and the transitions
 * between the selected ones; see {@link partNested}. The description is left out, as it speaks of the
 * whole diagram.
 */
export function stateDiagramPart(
  diagram: StateDiagram,
  ids: readonly string[],
): StateDiagram | undefined {
  const part = partNested(diagram.states, layoutStateDiagram(diagram).elements, ids);
  if (!part) return undefined;
  const { description: _, ...rest } = diagram;
  return {
    ...rest,
    states: part.elements,
    transitions: diagram.transitions.filter(
      (t) => part.selected.has(t.from) && part.selected.has(t.to),
    ),
  };
}
