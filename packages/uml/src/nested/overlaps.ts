import { ancestorsOf, type Nestable, nestingOf } from '@gravionlabs/cartouche-drawing';
import { overlaps, type Rect } from '@gravionlabs/cartouche-format';

/**
 * Whether `next`, the elements of a diagram made from that of `elements` by adding some, has two
 * drawn over each other that do not lie in one another and did not do so before: an added one, or
 * one that has grown with what was added inside it. `before` and `after` say where they are drawn.
 */
export function coversElements(
  elements: readonly Nestable[],
  next: readonly Nestable[],
  before: ReadonlyMap<string, Rect>,
  after: ReadonlyMap<string, Rect>,
): boolean {
  const nesting = nestingOf(next);
  const above = new Map(next.map(({ id }) => [id, new Set(ancestorsOf(nesting, id))]));
  const old = new Set(elements.map(({ id }) => id));
  /** Added, or drawn elsewhere or in another size than before. */
  const changed = next.filter(({ id }) => {
    const [a, b] = [before.get(id), after.get(id)!];
    return (
      !old.has(id) || a!.x !== b.x || a!.y !== b.y || a!.width !== b.width || a!.height !== b.height
    );
  });
  return changed.some(({ id }) =>
    next.some(
      ({ id: other }) =>
        other !== id &&
        !above.get(id)!.has(other) &&
        !above.get(other)!.has(id) &&
        overlaps(after.get(id)!, after.get(other)!) &&
        !(old.has(id) && old.has(other) && overlaps(before.get(id)!, before.get(other)!)),
    ),
  );
}
