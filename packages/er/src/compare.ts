// Two states of an entity-relationship diagram in one drawing. What was removed is put back into the
// new diagram, where it stays at its old position unless something new stands there; then both are laid
// out together, and what a card with removed attributes would cover makes room for it.

import {
  annotationIds,
  bendsAfterMove,
  type Point,
  type Rect,
  type SvgOptions,
} from '@gravionlabs/cartouche-format';
import {
  changeSummary,
  fieldChanges,
  type Mark,
  merge,
  mergeAnnotations,
  pair,
  roomFor,
  withoutCovering,
} from '@gravionlabs/cartouche-drawing';
import { attributeFields, diffErDiagrams, matchAttributes } from './diff';
import { layoutErDiagram } from './layout';
import type { Attribute, Entity, ErDiagram, Relationship } from './model';
import { entitySize } from './size';
import { drawErDiagram, renderErDiagramSvg } from './svg';

/** The {@link DiagramKind.diffSvg} of entity-relationship diagrams. */
export function renderErDiagramDiffSvg(
  from: ErDiagram,
  to: ErDiagram,
  options: SvgOptions = {},
): string {
  const diff = diffErDiagrams(from, to);
  if (diff.changes.length === 0 && diff.positionsChanged === 0) {
    return renderErDiagramSvg(to, options);
  }
  const { diagram, marks } = together(from, to, diff.changes);
  return drawErDiagram(diagram, options, { marks, now: to, summary: changeSummary(diff) });
}

/** The new diagram with what was removed, and the mark of everything in it that has one. */
function together(
  from: ErDiagram,
  to: ErDiagram,
  changes: ReturnType<typeof diffErDiagrams>['changes'],
): { diagram: ErDiagram; marks: ReadonlyMap<object, Mark> } {
  const marks = new Map<object, Mark>();
  const byId = <T extends { readonly id: string }>(old: readonly T[], now: readonly T[]) =>
    pair(old, now, ({ id }) => id);
  const entities = byId(from.entities, to.entities);
  const relationships = byId(from.relationships, to.relationships);

  // An id of something removed may name something else in the new diagram.
  const taken = new Set([
    ...[...to.entities, ...to.relationships].map(({ id }) => id),
    ...annotationIds(to),
  ]);
  const free = (id: string) => {
    let next = id;
    while (taken.has(next)) next += '~';
    taken.add(next);
    return next;
  };
  const renamed = new Map<object, string>();
  const newIds = new Map<string, string>();
  for (const value of [...entities.removed, ...relationships.removed]) {
    renamed.set(value, free(value.id));
  }
  for (const value of entities.removed) newIds.set(value.id, renamed.get(value)!);
  const at = (id: string) => newIds.get(id) ?? id;
  /** The removed relationship each one that is put back stands for. */
  const originals = new Map<Relationship, Relationship>();

  const changedIds = (element: string) =>
    new Set(
      changes.filter((c) => c.change === 'changed' && c.element === element).map(({ id }) => id!),
    );
  /** The list of the new diagram with the removed ones, each marked. */
  const list = <T extends { readonly id: string }>(
    element: string,
    old: readonly T[],
    now: readonly T[],
    { added, kept }: ReturnType<typeof byId<T>>,
    result: (value: T) => T,
    back: (value: T) => T,
  ): T[] => {
    const changed = changedIds(element);
    const is = new Map(kept);
    const stays = new Map(
      now.map((value) => {
        const next = result(value);
        const mark = added.includes(value)
          ? 'added'
          : changed.has(value.id)
            ? 'changed'
            : undefined;
        if (mark) marks.set(next, mark);
        return [value, next] as const;
      }),
    );
    return merge(
      [...stays.values()],
      old,
      (value) => stays.get(is.get(value)!),
      (value) => {
        if (!renamed.has(value)) return undefined;
        const ghost = back(value);
        marks.set(ghost, 'removed');
        return ghost;
      },
    );
  };

  const oldEntity = new Map(entities.kept.map(([old, now]) => [now, old]));
  const withAttributes = (now: Entity): Entity => {
    const old = oldEntity.get(now);
    if (!old) return { ...now };
    return { ...now, attributes: attributes(old.attributes, now.attributes, marks) };
  };

  const diagram: ErDiagram = {
    ...to,
    entities: list<Entity>('entity', from.entities, to.entities, entities, withAttributes, (e) => ({
      ...e,
      id: renamed.get(e)!,
    })),
    relationships: list<Relationship>(
      'relationship',
      from.relationships,
      to.relationships,
      relationships,
      (r) => ({ ...r }),
      (r) => {
        const ghost = { ...r, id: renamed.get(r)!, from: at(r.from), to: at(r.to) };
        originals.set(ghost, r);
        return ghost;
      },
    ),
  };
  const clear = withBends(withoutCovered(diagram, to, marks), from, to, originals, marks);
  const room = makeRoom(clear, to, marks);

  const targets = new Map([
    ...[...from.entities, ...from.relationships].map(({ id }) => [id, id] as const),
    ...[...renamed].map(([value, id]) => [(value as { id: string }).id, id] as const),
  ]);
  const merged = mergeAnnotations(from.annotations ?? [], to.annotations ?? [], {
    idOf: free,
    targetOf: (id) => targets.get(id),
  });
  for (const [annotation, mark] of merged.marks) marks.set(annotation, mark);
  if (merged.annotations.length === 0) return { diagram: room, marks };
  const both = { ...room, annotations: merged.annotations };
  const annotations = withoutCovering(
    merged.annotations,
    marks,
    () => coverable(from),
    () => coverable(both, (entity) => marks.get(entity) !== 'removed'),
  );
  return { diagram: { ...both, annotations }, marks };
}

/** What a removed note must not cover: the entities. */
function coverable(diagram: ErDiagram, stays: (entity: Entity) => boolean = () => true) {
  const { elements, annotations: places } = layoutErDiagram(diagram);
  const cards = new Map(
    diagram.entities.filter(stays).map(({ id }) => [id, elements.get(id)!] as const),
  );
  return { cards, places };
}

/**
 * `diagram` with the bends where its lines are drawn: a relationship whose two ends stand elsewhere
 * than in the diagram it comes from, by the same offset, takes its bends along.
 */
function withBends(
  diagram: ErDiagram,
  from: ErDiagram,
  to: ErDiagram,
  originals: ReadonlyMap<Relationship, Relationship>,
  marks: Map<object, Mark>,
): ErDiagram {
  if (!diagram.relationships.some((r) => r.bends)) return diagram;
  const drawn = layoutErDiagram(diagram).elements;
  const old = layoutErDiagram(from).elements;
  const now = layoutErDiagram(to).elements;
  return {
    ...diagram,
    relationships: diagram.relationships.map((relationship) => {
      if (!relationship.bends) return relationship;
      const original = originals.get(relationship);
      const source = original ?? relationship;
      const was = original ? old : now;
      const offset = (id: string, sourceId: string): Point | undefined => {
        const [a, b] = [was.get(sourceId), drawn.get(id)];
        return a && b && { x: b.x - a.x, y: b.y - a.y };
      };
      const start = offset(relationship.from, source.from);
      const end = offset(relationship.to, source.to);
      if (!start || !end) return relationship;
      const bends = bendsAfterMove(relationship.bends, start, end);
      return bends === relationship.bends
        ? relationship
        : marked(relationship, { ...relationship, bends }, marks);
    }),
  };
}

/** `next`, which takes the place of `value`, with the mark of that. */
function marked<T extends object>(value: T, next: T, marks: Map<object, Mark>): T {
  const mark = marks.get(value);
  if (mark) marks.set(next, mark);
  return next;
}

/** The attributes of a kept entity with the removed ones, each marked. */
function attributes(
  old: readonly Attribute[],
  now: readonly Attribute[],
  marks: Map<object, Mark>,
): Attribute[] {
  const { removed, added, kept } = matchAttributes(old, now);
  for (const attribute of added) marks.set(attribute, 'added');
  for (const [before, after] of kept) {
    if (fieldChanges(attributeFields(before), attributeFields(after)).length > 0)
      marks.set(after, 'changed');
  }
  const is = new Map(kept);
  return merge(
    now,
    old,
    (attribute) => is.get(attribute),
    (attribute) => {
      if (!removed.includes(attribute)) return undefined;
      marks.set(attribute, 'removed');
      return attribute;
    },
  );
}

/**
 * A removed entity cannot stand where it was when something of the new diagram stands there now: it
 * gives up its position, and the layout finds it a place.
 */
function withoutCovered(diagram: ErDiagram, to: ErDiagram, marks: Map<object, Mark>): ErDiagram {
  const layout = layoutErDiagram(to);
  const cards = to.entities.map((e) => layout.elements.get(e.id)!);
  const overlaps = (a: Rect, b: Rect) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  return {
    ...diagram,
    entities: diagram.entities.map((e) => {
      if (marks.get(e) !== 'removed' || !e.position) return e;
      const room = { ...e.position, ...entitySize(e) };
      if (!cards.some((card) => overlaps(room, card))) return e;
      const { position: _, ...free } = e;
      marks.set(free, 'removed');
      return free;
    }),
  };
}

/**
 * `diagram` with nothing covered by a card that shows its removed attributes; `to` has the cards as
 * they were when their places were good. Where one has to move, every entity gets a position, and the
 * bends of relationships move on in the same way.
 */
function makeRoom(diagram: ErDiagram, to: ErDiagram, marks: Map<object, Mark>): ErDiagram {
  const layout = layoutErDiagram(diagram);
  const corner = (id: string): Point => {
    const { x, y } = layout.elements.get(id)!;
    return { x, y };
  };
  const now = new Map(to.entities.map((e) => [e.id, e]));
  const place = roomFor(
    diagram.entities.map((e) => {
      const card = layout.elements.get(e.id)!;
      // A removed entity has not grown, and its id is none of the new diagram.
      const old = now.get(e.id);
      return { id: e.id, now: card, before: { ...corner(e.id), ...entitySize(old ?? e) } };
    }),
  );
  if (!place) return diagram;
  return {
    ...diagram,
    entities: diagram.entities.map((e) =>
      marked(e, { ...e, position: place(corner(e.id)) }, marks),
    ),
    relationships: diagram.relationships.map((r) =>
      r.bends ? marked(r, { ...r, bends: r.bends.map(place) }, marks) : r,
    ),
  };
}
