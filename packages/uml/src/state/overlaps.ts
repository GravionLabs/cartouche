import { overlaps } from '@gravionlabs/cartouche-format';
import { layoutStateDiagram } from './layout';
import type { StateDiagram } from './model';
import { ancestorsOf, nestingOf } from './nesting';

/**
 * Whether `next`, a diagram made from `diagram` by adding states, draws two states over each other
 * that do not lie in one another and did not do so before: an added one, or a state that has grown
 * with what was added inside it.
 */
export function coversStates(diagram: StateDiagram, next: StateDiagram): boolean {
  const before = layoutStateDiagram(diagram).elements;
  const after = layoutStateDiagram(next).elements;
  const nesting = nestingOf(next.states);
  const above = new Map(next.states.map(({ id }) => [id, new Set(ancestorsOf(nesting, id))]));
  const old = new Set(diagram.states.map(({ id }) => id));
  /** Added, or drawn elsewhere or in another size than before. */
  const changed = next.states.filter(({ id }) => {
    const [a, b] = [before.get(id), after.get(id)!];
    return (
      !old.has(id) || a!.x !== b.x || a!.y !== b.y || a!.width !== b.width || a!.height !== b.height
    );
  });
  return changed.some(({ id }) =>
    next.states.some(
      ({ id: other }) =>
        other !== id &&
        !above.get(id)!.has(other) &&
        !above.get(other)!.has(id) &&
        overlaps(after.get(id)!, after.get(other)!) &&
        !(old.has(id) && old.has(other) && overlaps(before.get(id)!, before.get(other)!)),
    ),
  );
}
