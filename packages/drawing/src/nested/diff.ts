// What differs between two diagrams whose elements lie in others. Elements and links are matched by
// their id; their order is not part of the diagram. An element that moved into or out of another one
// is changed in its field `parent`. Notes and frames follow the elements and links.

import type {
  Annotated,
  DiagramDiff,
  DiffOptions,
  ElementChange,
  Point,
} from '@gravionlabs/cartouche-format';
import { diffAnnotations } from '../annotations/compare';
import { changed, fieldChanges, type Fields, pair, type Pairs } from '../diff';

export interface NestedElement {
  readonly id: string;
  readonly name?: string;
  readonly parent?: string;
  readonly position?: Point;
}

export interface NestedLink {
  readonly id: string;
  readonly from: string;
  readonly to: string;
}

/** What a comparison reads of a kind of diagram. */
export interface NestedParts<D, E extends NestedElement, L extends NestedLink> {
  /** What an element and a link are called in the changes; no element is called as the links. */
  readonly element: (element: E) => string;
  readonly link: string;
  readonly elements: (diagram: D) => readonly E[];
  readonly links: (diagram: D) => readonly L[];
  /** The name of an element in the changes; its `name`, or else its id, without it. */
  readonly nameOf?: (element: E) => string;
  readonly diagramFields: (diagram: D) => Fields;
  /** With `parent`, without the position. */
  readonly elementFields: (element: E) => Fields;
  readonly linkFields: (link: L) => Fields;
}

export function diffNested<
  D extends Annotated & { readonly name: string },
  E extends NestedElement,
  L extends NestedLink,
>(
  parts: NestedParts<D, E, L>,
  from: D,
  to: D,
  { positions = false }: DiffOptions = {},
): DiagramDiff {
  let positionsChanged = 0;
  /** The position, when it differs and is to be listed. */
  const moved = (before: E, after: E) => {
    const fields = fieldChanges({ position: before.position }, { position: after.position });
    if (fields.length > 0) positionsChanged++;
    return positions ? fields : [];
  };
  const elementName = parts.nameOf ?? (({ id, name }: E) => name ?? id);
  const names = new Map(
    [...parts.elements(from), ...parts.elements(to)].map((e) => [e.id, elementName(e)]),
  );
  const linkName = ({ from, to }: L) => `${names.get(from) ?? from} → ${names.get(to) ?? to}`;

  const changes: ElementChange[] = changed(
    'diagram',
    to.name,
    undefined,
    fieldChanges(parts.diagramFields(from), parts.diagramFields(to)),
  );

  const list = <T extends { readonly id: string }>(
    element: (value: T) => string,
    { removed, added, kept }: Pairs<T>,
    name: (value: T) => string,
    fields: (old: T, now: T) => ElementChange['fields'],
  ) => {
    for (const value of removed) {
      changes.push({
        change: 'removed',
        element: element(value),
        name: name(value),
        id: value.id,
      });
    }
    for (const value of added) {
      changes.push({
        change: 'added',
        element: element(value),
        name: name(value),
        id: value.id,
      });
    }
    for (const [old, now] of kept) {
      changes.push(...changed(element(now), name(now), now.id, fields(old, now)!));
    }
  };
  const byId = <T extends { readonly id: string }>(before: readonly T[], after: readonly T[]) =>
    pair(before, after, ({ id }) => id);

  list(parts.element, byId(parts.elements(from), parts.elements(to)), elementName, (old, now) => [
    ...fieldChanges(parts.elementFields(old), parts.elementFields(now)),
    ...moved(old, now),
  ]);
  list(
    () => parts.link,
    byId(parts.links(from), parts.links(to)),
    linkName,
    (old, now) => fieldChanges(parts.linkFields(old), parts.linkFields(now)),
  );

  const annotations = diffAnnotations(from.annotations ?? [], to.annotations ?? [], { positions });
  return {
    changes: [...changes, ...annotations.changes],
    positionsChanged: positionsChanged + annotations.positionsChanged,
  };
}
