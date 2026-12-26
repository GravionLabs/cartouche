// Two states of a diagram whose elements lie in others, as one diagram. What was removed is put back
// into the new one: in the element it lay in and at its old position, unless it would cover something
// there; then both are laid out together.

import {
  ancestorsOf,
  type DiagramLayout,
  type ElementChange,
  nestingOf,
  type Rect,
} from '@gravionlabs/cartouche-format';
import { type Mark, merge, overlaps, pair } from '@gravionlabs/cartouche-drawing';
import type { NestedElement, NestedLink, NestedParts } from './diff';

/** What laying out two states together needs beside what a comparison reads. */
export interface NestedDrawing<D, E extends NestedElement, L extends NestedLink> {
  readonly layout: (diagram: D) => DiagramLayout;
  /** The diagram with other elements and links. */
  readonly withParts: (diagram: D, elements: readonly E[], links: readonly L[]) => D;
  /** The room between the border of an element and what lies in it, and the height of its heading. */
  readonly padding: number;
  readonly headingOf: (element: E) => number;
}

/** The elements and links of the new diagram with the removed ones, and the mark of each. */
export function together<D, E extends NestedElement, L extends NestedLink>(
  parts: NestedParts<D, E, L>,
  drawing: NestedDrawing<D, E, L>,
  from: D,
  to: D,
  changes: readonly ElementChange[],
): {
  elements: readonly E[];
  links: readonly L[];
  marks: ReadonlyMap<object, Mark>;
} {
  const marks = new Map<object, Mark>();
  const byId = <T extends { readonly id: string }>(old: readonly T[], now: readonly T[]) =>
    pair(old, now, ({ id }) => id);
  const [oldElements, newElements] = [parts.elements(from), parts.elements(to)];
  const [oldLinks, newLinks] = [parts.links(from), parts.links(to)];
  const elements = byId(oldElements, newElements);
  const links = byId(oldLinks, newLinks);

  // An id of something removed may name something else in the new diagram, also where that refers
  // to nothing: what is put back must not give it a meaning.
  const taken = new Set([
    ...[...newElements, ...newLinks].map(({ id }) => id),
    ...newElements.flatMap((e) => e.parent ?? []),
    ...newLinks.flatMap((l) => [l.from, l.to]),
  ]);
  const rename = (removed: readonly { readonly id: string }[]) => {
    const ids = new Map<string, string>();
    for (const { id } of removed) {
      let next = id;
      while (taken.has(next)) next += '~';
      taken.add(next);
      ids.set(id, next);
    }
    return (id: string) => ids.get(id) ?? id;
  };
  const elementId = rename(elements.removed);
  const linkId = rename(links.removed);

  /** The list of the new diagram with the removed ones, each marked. */
  const list = <T extends { readonly id: string }>(
    element: string,
    old: readonly T[],
    now: readonly T[],
    { removed, added, kept }: ReturnType<typeof byId<T>>,
    back: (value: T) => T,
  ): T[] => {
    const changed = new Set(
      changes.filter((c) => c.change === 'changed' && c.element === element).map(({ id }) => id),
    );
    const stays = new Map(
      now.map((value) => {
        const next = { ...value };
        const mark = added.includes(value)
          ? 'added'
          : changed.has(value.id)
            ? 'changed'
            : undefined;
        if (mark) marks.set(next, mark);
        return [value, next] as const;
      }),
    );
    const is = new Map(kept);
    return merge(
      [...stays.values()],
      old,
      (value) => stays.get(is.get(value)!),
      (value) => {
        if (!removed.includes(value)) return undefined;
        const ghost = back(value);
        marks.set(ghost, 'removed');
        return ghost;
      },
    );
  };

  const oldIds = new Set(oldElements.map(({ id }) => id));
  const all = list(parts.element, oldElements, newElements, elements, ({ parent, ...element }) => {
    // A parent that the old diagram did not have was none there.
    const holder = parent !== undefined && oldIds.has(parent) ? { parent: elementId(parent) } : {};
    return { ...element, id: elementId(element.id), ...holder } as E;
  });
  // A removed link that named no element was not drawn, and is not now.
  const drawn = links.removed.filter((l) => oldIds.has(l.from) && oldIds.has(l.to));
  const allLinks = list(parts.link, oldLinks, newLinks, { ...links, removed: drawn }, (link) => ({
    ...link,
    id: linkId(link.id),
    from: elementId(link.from),
    to: elementId(link.to),
  }));

  const combined = drawing.withParts(to, all, allLinks);
  const placed = insideLeaves(drawing, parts, to, combined, marks);
  const clear = withoutCovered(drawing, parts, to, placed, marks);
  return { elements: parts.elements(clear), links: allLinks, marks };
}

function withoutPosition<E extends NestedElement>(element: E): E {
  const { position: _, ...rest } = element;
  return rest as E;
}

/** Takes the mark of an element over to what replaces it. */
function replaced<E extends object>(marks: Map<object, Mark>, old: E, next: E): E {
  const mark = marks.get(old);
  if (mark) marks.set(next, mark);
  return next;
}

/**
 * An element of the new diagram that had others inside only before has a position of its own, which
 * it would lose to them. So they are laid out on their own and put inside it, at that position.
 */
function insideLeaves<D, E extends NestedElement, L extends NestedLink>(
  drawing: NestedDrawing<D, E, L>,
  parts: NestedParts<D, E, L>,
  to: D,
  combined: D,
  marks: Map<object, Mark>,
): D {
  const elements = parts.elements(combined);
  const { childrenOf } = nestingOf(elements);
  const holding = nestingOf(parts.elements(to)).childrenOf;
  const moved = new Map<E, E>();
  for (const leaf of elements) {
    const inside = childrenOf.get(leaf.id);
    if (!inside || !leaf.position || marks.get(leaf) === 'removed' || holding.has(leaf.id))
      continue;
    const subtree = (element: E): E[] => [
      element,
      ...(childrenOf.get(element.id) ?? []).flatMap(subtree),
    ];
    const removed = inside.flatMap(subtree);
    const free = removed.map(withoutPosition);
    const layout = drawing.layout(drawing.withParts(to, free, []));
    const rects = free.map(({ id }) => layout.elements.get(id)!);
    const dx = leaf.position.x + drawing.padding - Math.min(...rects.map(({ x }) => x));
    const dy =
      leaf.position.y +
      drawing.headingOf(leaf) +
      drawing.padding -
      Math.min(...rects.map(({ y }) => y));
    removed.forEach((element, i) => {
      if (childrenOf.has(element.id)) {
        moved.set(element, replaced(marks, element, free[i]!));
        return;
      }
      const position = { x: rects[i]!.x + dx, y: rects[i]!.y + dy };
      moved.set(element, replaced(marks, element, { ...element, position }));
    });
  }
  if (moved.size === 0) return combined;
  return drawing.withParts(
    to,
    elements.map((element) => moved.get(element) ?? element),
    parts.links(combined),
  );
}

/**
 * A removed element cannot stand where it was when it, or an element it lies in, would then cover one
 * of the new diagram that it did not cover without it: it gives up its position, and the layout finds
 * it a place. It is asked of the layout of both states, until no removed element covers anything.
 */
function withoutCovered<D, E extends NestedElement, L extends NestedLink>(
  drawing: NestedDrawing<D, E, L>,
  parts: NestedParts<D, E, L>,
  to: D,
  combined: D,
  marks: Map<object, Mark>,
): D {
  const before = drawing.layout(to).elements;
  let diagram = combined;
  for (;;) {
    const elements = parts.elements(diagram);
    const rects = drawing.layout(diagram).elements;
    const nesting = nestingOf(elements);
    const above = new Map(elements.map((e) => [e.id, new Set(ancestorsOf(nesting, e.id))]));
    const stay = elements.filter((e) => marks.get(e) !== 'removed');
    /** Whether `id` covers an element of the new diagram that neither holds it nor lies in it. */
    const covers = (id: string) =>
      stay.some(
        (other) =>
          other.id !== id &&
          !above.get(id)!.has(other.id) &&
          !above.get(other.id)!.has(id) &&
          overlaps(rects.get(id)!, rects.get(other.id)!) &&
          !coveredBefore(before, id, other.id),
      );
    const next = elements.map((element) => {
      if (marks.get(element) !== 'removed' || !element.position) return element;
      if (![element.id, ...above.get(element.id)!].some(covers)) return element;
      return replaced(marks, element, withoutPosition(element));
    });
    if (next.every((element, i) => element === elements[i])) return diagram;
    diagram = drawing.withParts(to, next, parts.links(diagram));
  }
}

const coveredBefore = (before: ReadonlyMap<string, Rect>, a: string, b: string): boolean => {
  const [one, other] = [before.get(a), before.get(b)];
  return one !== undefined && other !== undefined && overlaps(one, other);
};
