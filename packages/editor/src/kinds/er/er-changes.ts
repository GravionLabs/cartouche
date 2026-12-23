// What the gestures on the canvas do to an entity-relationship diagram; each is one call of
// `DocumentStore.apply`.
import {
  addEntity,
  addRelationship,
  type Cardinalities,
  changeEntity,
  changeRelationship,
  type ErDiagram,
  layoutErDiagram,
  moveEntity,
  removeEntity,
  removeRelationship,
  setDirection as storeDirection,
  setSpacing as storeSpacing,
} from '@gravionlabs/cartouche-er';
import { type Direction, placesBeside, type Spacing } from '@gravionlabs/cartouche-format';
import type { CanvasLink, CanvasMove, CanvasRelink } from '../../canvas/canvas-model';

/**
 * Stores where entities were moved to. The automatic layout would arrange the rest anew around what
 * has a position, so the first move also stores where everything else is.
 */
export function moveElements(diagram: ErDiagram, moves: readonly CanvasMove[]): ErDiagram {
  const { elements } = layoutErDiagram(diagram);
  const moved = moves.filter(({ id, position }) => {
    const rect = elements.get(id);
    return (
      diagram.entities.some((e) => e.id === id) &&
      rect &&
      (Math.round(position.x) !== rect.x || Math.round(position.y) !== rect.y)
    );
  });
  if (moved.length === 0) return diagram;

  let next = diagram;
  for (const { id, position } of diagram.entities) {
    if (position) continue;
    const { x, y } = elements.get(id)!;
    next = moveEntity(next, id, { x, y });
  }
  return moved.reduce((result, { id, position }) => moveEntity(result, id, position), next);
}

/** Removes the relationships, and the entities with their relationships. */
export function removeElements(diagram: ErDiagram, ids: readonly string[]): ErDiagram {
  return ids.reduce((next, id) => removeRelationship(removeEntity(next, id), id), diagram);
}

/** A relationship from the source to the target of a drawn line. */
export function relate(
  diagram: ErDiagram,
  { sourceId, targetId }: CanvasLink,
  cardinality: Cardinalities,
): { diagram: ErDiagram; id?: string } {
  const next = addRelationship(diagram, { from: sourceId, to: targetId, cardinality });
  return next === diagram ? { diagram } : { diagram: next, id: next.relationships.at(-1)?.id };
}

/** A relationship whose end was dragged to another entity. */
export function moveRelationshipEnd(
  diagram: ErDiagram,
  { id, sourceId, targetId }: CanvasRelink,
): ErDiagram {
  return changeRelationship(diagram, id, { from: sourceId, to: targetId });
}

/** A first entity, or another one, with a name no entity has. */
export function addNewEntity(diagram: ErDiagram): { diagram: ErDiagram; id?: string } {
  const names = new Set(diagram.entities.map((e) => e.name));
  let name = 'Entity';
  for (let n = 2; names.has(name); n++) name = `Entity${n}`;
  const next = addEntity(diagram, { name });
  return { diagram: next, id: next.entities.at(-1)?.id };
}

/**
 * A new entity beside another one: to the right, else below, left or above, where it covers nothing.
 * Like a move, it first stores where everything is, so that nothing else is arranged anew.
 */
export function addEntityBeside(
  diagram: ErDiagram,
  beside: string,
): { diagram: ErDiagram; id?: string } {
  const { elements } = layoutErDiagram(diagram);
  if (!diagram.entities.some((e) => e.id === beside)) return { diagram };
  const pinned = diagram.entities.reduce((next, { id, position }) => {
    if (position) return next;
    const { x, y } = elements.get(id)!;
    return moveEntity(next, id, { x, y });
  }, diagram);
  const { diagram: added, id } = addNewEntity(pinned);
  const [place] = placesBeside(
    elements.get(beside)!,
    layoutErDiagram(added).elements.get(id!)!,
    diagram.entities.map((e) => elements.get(e.id)!),
  );
  return { diagram: moveEntity(added, id!, { x: place!.x, y: place!.y }), id };
}

/** Nothing changes for an empty name. */
export function renameEntity(diagram: ErDiagram, id: string, name: string): ErDiagram {
  return changeEntity(diagram, id, { name: name.trim() });
}

/** Choosing what holds already is no change. */
export function setDirection(diagram: ErDiagram, direction: Direction): ErDiagram {
  return direction === (diagram.direction ?? 'top-bottom')
    ? diagram
    : storeDirection(diagram, direction);
}

/** `normal` is stored as no value. */
export function setSpacing(diagram: ErDiagram, spacing: Spacing): ErDiagram {
  if (spacing === (diagram.spacing ?? 'normal')) return diagram;
  return storeSpacing(diagram, spacing === 'normal' ? undefined : spacing);
}

/** Whether an entity has a given position. */
export const isArranged = ({ entities }: ErDiagram): boolean => entities.some((e) => e.position);
