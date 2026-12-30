// Two states of a diagram whose elements lie in others, as one diagram. What was removed is put back
// into the new one: in the element it lay in and at its old position, unless it would cover something
// there; then both are laid out together, and what an element grown around it would cover makes room.
// The notes and frames come last, as they move nothing.

import {
  type Annotated,
  type Annotation,
  ancestorsOf,
  annotationIds,
  type DiagramLayout,
  type ElementChange,
  nestingOf,
  type NoteAnnotation,
  type Rect,
} from '@gravionlabs/cartouche-format';
import { mergeAnnotations } from '../annotations/compare';
import type { Mark } from '../comparison';
import { merge, pair } from '../diff';
import { overlaps } from '../route/rect-index';
import type { NestedElement, NestedLink, NestedParts } from './diff';

/** What laying out two states together needs beside what a comparison reads. */
export interface NestedDrawing<D, E extends NestedElement, L extends NestedLink> {
  readonly layout: (diagram: D) => DiagramLayout;
  /** The diagram with other elements and links. */
  readonly withParts: (diagram: D, elements: readonly E[], links: readonly L[]) => D;
  /** The room between the border of an element and what lies in it, and the height of its heading. */
  readonly padding: number;
  readonly headingOf: (element: E) => number;
  /** Whether others can lie in this element; every one can without it. */
  readonly holds?: (element: E) => boolean;
}

/**
 * The elements, links, notes and frames of the new diagram with the removed ones, and the mark of
 * each.
 */
export function together<D extends Annotated, E extends NestedElement, L extends NestedLink>(
  parts: NestedParts<D, E, L>,
  drawing: NestedDrawing<D, E, L>,
  from: D,
  to: D,
  changes: readonly ElementChange[],
): {
  elements: readonly E[];
  links: readonly L[];
  /** `undefined` for none, as in a model. */
  annotations: readonly Annotation[] | undefined;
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
  // to nothing or is a note or frame: what is put back must not give it a meaning.
  const taken = new Set([
    ...[...newElements, ...newLinks].map(({ id }) => id),
    ...newElements.flatMap((e) => e.parent ?? []),
    ...newLinks.flatMap((l) => [l.from, l.to]),
    ...annotationIds(to),
  ]);
  const free = (id: string) => {
    let next = id;
    while (taken.has(next)) next += '~';
    taken.add(next);
    return next;
  };
  const rename = (removed: readonly { readonly id: string }[]) => {
    const ids = new Map(removed.map(({ id }) => [id, free(id)]));
    return (id: string) => ids.get(id) ?? id;
  };
  const elementId = rename(elements.removed);
  const linkId = rename(links.removed);

  /** The list of the new diagram with the removed ones, each marked. */
  const list = <T extends { readonly id: string }>(
    link: boolean,
    old: readonly T[],
    now: readonly T[],
    { removed, added, kept }: ReturnType<typeof byId<T>>,
    back: (value: T) => T,
  ): T[] => {
    const changed = new Set(
      changes
        .filter((c) => c.change === 'changed' && (c.element === parts.link) === link)
        .map(({ id }) => id),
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
  /** Whether what the new diagram has under this id can still hold what was removed. */
  const holdsNow = (id: string) => {
    const now = newElements.find((e) => e.id === id);
    return !now || (drawing.holds?.(now) ?? true);
  };
  const all = list(false, oldElements, newElements, elements, ({ parent, ...element }) => {
    // A parent that the old diagram did not have was none there.
    const held = parent !== undefined && oldIds.has(parent) && holdsNow(elementId(parent));
    const holder = held ? { parent: elementId(parent) } : {};
    return { ...element, id: elementId(element.id), ...holder } as E;
  });
  // A removed link that named no element was not drawn, and is not now.
  const drawn = links.removed.filter((l) => oldIds.has(l.from) && oldIds.has(l.to));
  const allLinks = list(true, oldLinks, newLinks, { ...links, removed: drawn }, (link) => ({
    ...link,
    id: linkId(link.id),
    from: elementId(link.from),
    to: elementId(link.to),
  }));

  const combined = drawing.withParts(to, all, allLinks);
  const placed = insideLeaves(drawing, parts, to, combined, marks);
  const clear = withoutCovered(drawing, parts, to, placed, marks);
  const roomy = withRoom(drawing, parts, to, clear, marks);

  const oldLinkIds = new Set(oldLinks.map(({ id }) => id));
  const merged = mergeAnnotations(from.annotations ?? [], to.annotations ?? [], {
    idOf: free,
    targetOf: (id) =>
      oldIds.has(id) ? elementId(id) : oldLinkIds.has(id) ? linkId(id) : undefined,
  });
  for (const [annotation, mark] of merged.marks) marks.set(annotation, mark);
  const annotations =
    merged.annotations.length > 0
      ? withoutCovering(drawing, parts, from, { ...roomy, annotations: merged.annotations }, marks)
      : undefined;
  return { elements: parts.elements(roomy), links: allLinks, annotations, marks };
}

/**
 * The notes and frames of a diagram with both states. As a removed element, a removed note gives up
 * its position when it would cover something of the new diagram there that it did not cover before.
 */
function withoutCovering<D extends Annotated, E extends NestedElement, L extends NestedLink>(
  drawing: NestedDrawing<D, E, L>,
  parts: NestedParts<D, E, L>,
  from: D,
  combined: D,
  marks: Map<object, Mark>,
): readonly Annotation[] {
  const annotations = combined.annotations ?? [];
  const placed = (annotation: Annotation): annotation is NoteAnnotation =>
    marks.get(annotation) === 'removed' &&
    annotation.type === 'note' &&
    annotation.position !== undefined;
  if (!annotations.some(placed)) return annotations;

  /** What a note covers: a card, the heading of an element with others in it, a note or a name. */
  const solid = (diagram: D): ReadonlyMap<string, Rect> => {
    const { elements, annotations: places } = drawing.layout(diagram);
    const all = parts.elements(diagram);
    const { childrenOf } = nestingOf(all);
    return new Map([
      ...all.map((element) => {
        const rect = elements.get(element.id)!;
        const holds = childrenOf.has(element.id);
        return [
          element.id,
          holds ? { ...rect, height: drawing.headingOf(element) } : rect,
        ] as const;
      }),
      ...(places?.notes ?? []),
      ...[...(places?.frames ?? [])].flatMap(([id, { name }]) =>
        name ? [[id, name] as const] : [],
      ),
    ]);
  };
  const [before, now] = [solid(from), solid(combined)];
  const stay = [...parts.elements(combined), ...annotations].filter(
    (value) => marks.get(value) !== 'removed',
  );
  const over = (rect: Rect, other: Rect | undefined) => !!other && overlaps(rect, other);
  return annotations.map((annotation) => {
    if (!placed(annotation)) return annotation;
    // With its position it stands exactly where it stood in the old diagram.
    const rect = now.get(annotation.id)!;
    const covers = stay.some(({ id }) => over(rect, now.get(id)) && !over(rect, before.get(id)));
    if (!covers) return annotation;
    const { position: _, ...rest } = annotation;
    return replaced(marks, annotation, rest);
  });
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
 * Which elements of a diagram with both states cover one of the new diagram that neither holds them
 * nor lies in them, and that they did not cover without what was removed.
 */
function covering<D, E extends NestedElement, L extends NestedLink>(
  drawing: NestedDrawing<D, E, L>,
  parts: NestedParts<D, E, L>,
  before: ReadonlyMap<string, Rect>,
  diagram: D,
  marks: ReadonlyMap<object, Mark>,
): { above: ReadonlyMap<string, ReadonlySet<string>>; covers: (id: string) => boolean } {
  const elements = parts.elements(diagram);
  const rects = drawing.layout(diagram).elements;
  const nesting = nestingOf(elements);
  const above = new Map(elements.map((e) => [e.id, new Set(ancestorsOf(nesting, e.id))]));
  const stay = elements.filter((e) => marks.get(e) !== 'removed');
  const covers = (id: string) =>
    stay.some(
      (other) =>
        other.id !== id &&
        !above.get(id)!.has(other.id) &&
        !above.get(other.id)!.has(id) &&
        overlaps(rects.get(id)!, rects.get(other.id)!) &&
        !coveredBefore(before, id, other.id),
    );
  return { above, covers };
}

/**
 * A removed element cannot stand where it was when it, or an element it lies in, would then cover one
 * of the new diagram that it did not cover without it: it gives up its position, and the layout finds
 * it a place. It is asked of the layout of both states, until no removed element with a position
 * covers anything.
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
    const { above, covers } = covering(drawing, parts, before, diagram, marks);
    const next = elements.map((element) => {
      if (marks.get(element) !== 'removed' || !element.position) return element;
      if (![element.id, ...above.get(element.id)!].some(covers)) return element;
      return replaced(marks, element, withoutPosition(element));
    });
    if (next.every((element, i) => element === elements[i])) return diagram;
    diagram = drawing.withParts(to, next, parts.links(diagram));
  }
}

/** Where the drawing is pulled apart for an element that has grown: from `at` on, by `by`. */
interface Cut {
  readonly at: number;
  readonly by: number;
  /** The grown element; what lies in it stays. */
  readonly owner: string;
}

/**
 * An element grown around a removed one may cover another, wherever the layout put the removed one.
 * Then what is below the grown one (or to its right) before it grew moves on by what it has grown, so
 * that the arrangement of the new diagram stays as it is.
 */
function withRoom<D, E extends NestedElement, L extends NestedLink>(
  drawing: NestedDrawing<D, E, L>,
  parts: NestedParts<D, E, L>,
  to: D,
  combined: D,
  marks: Map<object, Mark>,
): D {
  const before = drawing.layout(to).elements;
  const crowded = (diagram: D) => {
    const { covers } = covering(drawing, parts, before, diagram, marks);
    return parts.elements(diagram).some(({ id }) => covers(id));
  };
  if (!crowded(combined)) return combined;

  // What is new or kept stands where the new diagram has it, so that only what was removed can grow
  // an element. A holder that was a leaf gets what lies in it at its place again.
  const holding = nestingOf(parts.elements(to)).childrenOf;
  const pinned = parts.elements(combined).map((element) => {
    if (marks.get(element) === 'removed' || holding.has(element.id)) return element;
    const { x, y } = before.get(element.id)!;
    return replaced(marks, element, { ...element, position: { x, y } });
  });
  let diagram = drawing.withParts(to, pinned, parts.links(combined));
  diagram = insideLeaves(drawing, parts, to, diagram, marks);

  // Room for one element can stretch another, which then needs room too.
  for (let round = 0; round < pinned.length && crowded(diagram); round++) {
    const elements = parts.elements(diagram);
    const { above } = covering(drawing, parts, before, diagram, marks);
    const now = drawing.layout(diagram).elements;
    const stay = elements.filter((e) => marks.get(e) !== 'removed');
    const small = drawing.layout(drawing.withParts(to, stay, [])).elements;
    const down: Cut[] = [];
    const across: Cut[] = [];
    for (const { id } of stay) {
      const [was, is] = [small.get(id)!, now.get(id)!];
      for (const other of stay) {
        if (other.id === id || above.get(id)!.has(other.id) || above.get(other.id)!.has(id))
          continue;
        const rect = small.get(other.id)!;
        if (overlaps(was, rect) || !overlaps(is, now.get(other.id)!)) continue;
        if (rect.y >= was.y + was.height) {
          const at = was.y + was.height;
          down.push({ at, by: is.y + is.height - at, owner: id });
        } else if (rect.x >= was.x + was.width) {
          const at = was.x + was.width;
          across.push({ at, by: is.x + is.width - at, owner: id });
        }
      }
    }
    if (down.length === 0 && across.length === 0) break;

    const along = (cuts: readonly Cut[], id: string, value: number) => {
      const by = new Map<number, number>();
      for (const cut of cuts) {
        if (cut.at > value || above.get(id)!.has(cut.owner)) continue;
        by.set(cut.at, Math.max(cut.by, by.get(cut.at) ?? 0));
      }
      return [...by.values()].reduce((sum, step) => sum + step, value);
    };
    const moved = elements.map((element) => {
      const { id, position } = element;
      if (!position) return element;
      const next = { x: along(across, id, position.x), y: along(down, id, position.y) };
      return replaced(marks, element, { ...element, position: next });
    });
    diagram = drawing.withParts(to, moved, parts.links(diagram));
  }
  return diagram;
}

const coveredBefore = (before: ReadonlyMap<string, Rect>, a: string, b: string): boolean => {
  const [one, other] = [before.get(a), before.get(b)];
  return one !== undefined && other !== undefined && overlaps(one, other);
};
