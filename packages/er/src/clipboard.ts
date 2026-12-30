// Taking a part of an entity-relationship diagram over into the same or another one, as pure
// functions.

import {
  type PastedPart,
  placesFor,
  type Point,
  shiftedBends,
  unionRects,
} from '@gravionlabs/cartouche-format';
import { addEntity, addRelationship } from './edits';
import { layoutErDiagram } from './layout';
import { ER_DIAGRAM_KIND, ER_DIAGRAM_VERSION, type ErDiagram } from './model';

/**
 * The selected entities as a diagram of their own, or `undefined` when there are none, with the
 * relationships whose two ends are copied, with their bends. Each entity has the place it is drawn at.
 */
export function copyErElements(diagram: ErDiagram, ids: readonly string[]): ErDiagram | undefined {
  const selected = new Set(ids);
  const entities = diagram.entities.filter((e) => selected.has(e.id));
  if (entities.length === 0) return undefined;

  const { elements } = layoutErDiagram(diagram);
  const copied = new Set(entities.map((e) => e.id));
  return {
    kind: ER_DIAGRAM_KIND,
    version: ER_DIAGRAM_VERSION,
    name: diagram.name,
    entities: entities.map((e) => {
      const { x, y } = elements.get(e.id)!;
      return { ...e, position: { x, y } };
    }),
    relationships: diagram.relationships.filter((r) => copied.has(r.from) && copied.has(r.to)),
  };
}

/**
 * The elements of `copy` added to the diagram under new ids; no element that was there changes.
 * `ids` are those of the added ones.
 *
 * An entity is taken for the original of a copied one when it has its id and name. The copies then
 * stand beside the originals; without originals they stand around `middle`. They get free places as
 * their positions if what is there is then drawn where it was; else the automatic layout places
 * them, as where a position would move entities it places. The bends of the added relationships move
 * with their block; without a place they have none.
 */
export function pasteErElements(
  diagram: ErDiagram,
  copy: ErDiagram,
  middle?: Point,
): PastedPart<ErDiagram> {
  if (copy.entities.length === 0) return { diagram, ids: [], idOf: new Map() };

  const drawn = layoutErDiagram(diagram).elements;
  const shape = layoutErDiagram(copy).elements;
  const originals = copy.entities.flatMap(
    ({ id, name }) => diagram.entities.find((e) => e.id === id && e.name === name) ?? [],
  );
  const block = unionRects(copy.entities.map((e) => shape.get(e.id)!));
  const places = placesFor(
    block,
    diagram.entities.map((e) => drawn.get(e.id)!),
    originals.length > 0 ? unionRects(originals.map((e) => drawn.get(e.id)!)) : undefined,
    middle,
  );

  /** The diagram with the copies, their block at `place`; without one they have no positions. */
  const add = (place: Point | undefined) => {
    let next = diagram;
    const offset = place && { x: place.x - block.x, y: place.y - block.y };
    const entityIds = new Map<string, string>();
    for (const { id, position: _, ...fields } of copy.entities) {
      const { x, y } = shape.get(id)!;
      next = addEntity(next, {
        ...fields,
        ...(offset ? { position: { x: x + offset.x, y: y + offset.y } } : {}),
      });
      entityIds.set(id, next.entities.at(-1)!.id);
    }
    const idOf = new Map(entityIds);
    for (const { id, from, to, bends, ...fields } of copy.relationships) {
      const ends = { from: entityIds.get(from), to: entityIds.get(to) };
      if (ends.from === undefined || ends.to === undefined) continue;
      next = addRelationship(next, {
        ...fields,
        from: ends.from,
        to: ends.to,
        ...(offset && bends ? { bends: shiftedBends(bends, offset) } : {}),
      });
      idOf.set(id, next.relationships.at(-1)!.id);
    }
    return { diagram: next, ids: [...idOf.values()], idOf };
  };

  /** Whether all entities that were there are drawn where they were. */
  const unmoved = (next: ErDiagram): boolean => {
    const after = layoutErDiagram(next).elements;
    return diagram.entities.every(({ id }) => {
      const [a, b] = [drawn.get(id)!, after.get(id)!];
      return a.x === b.x && a.y === b.y;
    });
  };

  for (const place of places) {
    const result = add(place);
    if (unmoved(result.diagram)) return result;
  }
  return add(undefined);
}
