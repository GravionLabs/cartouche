import { framedIds, partAnnotations, partNested } from '@gravionlabs/cartouche-format';
import { stateDiagramAnnotations as support } from './annotations';
import { layoutStateDiagram } from './layout';
import type { StateDiagram } from './model';

/**
 * The part of the diagram that `ids` select, to draw it alone, or `undefined` when they name nothing
 * of it: the selected states and those inside them, with the states around them and the transitions
 * between the selected ones; see {@link partNested}. Notes and frames go with the selected ones, see
 * {@link partAnnotations}. The description is left out, as it speaks of the whole diagram.
 */
export function stateDiagramPart(
  diagram: StateDiagram,
  ids: readonly string[],
): StateDiagram | undefined {
  const places = layoutStateDiagram(diagram).elements;
  const part = partNested(diagram.states, places, framedIds(support, diagram, ids));
  const states = part?.elements ?? [];
  const transitions = diagram.transitions.filter(
    (t) => part?.selected.has(t.from) && part.selected.has(t.to),
  );
  const annotations = partAnnotations(support, diagram, {
    selected: ids,
    taken: [...(part?.selected ?? []), ...transitions.map(({ id }) => id)],
    places,
  });
  if (states.length === 0 && annotations.length === 0) return undefined;
  const { description: _, annotations: __, ...rest } = diagram;
  return {
    ...rest,
    states,
    transitions,
    ...(annotations.length > 0 && { annotations }),
  };
}
