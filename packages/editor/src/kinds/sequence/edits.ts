// What the canvas does to a sequence diagram, as pure functions on the edits of the core. A drop
// only ever changes an order: no coordinate reaches the model.
import {
  isFragment,
  layoutSequenceDiagram,
  moveMessage,
  moveParticipant,
  removeMessage,
  removeParticipant,
  sequenceElements,
  type Fragment,
  type Place,
  type SequenceDiagram,
  type SequenceDiagramLayout,
  type SequenceItem,
} from '@gravionlabs/cartouche-uml';
import type { CanvasMove } from '../../canvas/canvas-model';

/** Removes the participants and messages with these ids. */
export function removeElements(diagram: SequenceDiagram, ids: readonly string[]): SequenceDiagram {
  return ids.reduce((next, id) => removeMessage(removeParticipant(next, id), id), diagram);
}

/**
 * The diagram after nodes of the canvas were dropped: participants take the order of their places
 * across, a message the place among the messages that its height says.
 */
export function dropNodes(diagram: SequenceDiagram, moves: readonly CanvasMove[]): SequenceDiagram {
  const layout = layoutSequenceDiagram(diagram);
  const participants = reorderParticipants(diagram, layout, moves);
  return dropMessages(participants, layout, moves);
}

function reorderParticipants(
  diagram: SequenceDiagram,
  layout: SequenceDiagramLayout,
  moves: readonly CanvasMove[],
): SequenceDiagram {
  const moved = new Map(moves.map((move) => [move.id, move.position.x]));
  const centers = diagram.participants.map(({ id }) => {
    const left = moved.get(id);
    const box = layout.elements.get(id)!;
    return { id, x: left === undefined ? box.x + box.width / 2 : left + box.width / 2 };
  });
  return centers
    .sort((a, b) => a.x - b.x)
    .reduce((next, { id }, index) => moveParticipant(next, id, index), diagram);
}

/**
 * `diagram` has the messages as they were shown when they were dragged, and `layout` is that of this
 * view. Each message is put by the height it was dropped at, one after the other.
 */
function dropMessages(
  diagram: SequenceDiagram,
  layout: SequenceDiagramLayout,
  moves: readonly CanvasMove[],
): SequenceDiagram {
  const drops = moves.flatMap(({ id, position }) => {
    const route = layout.routes.get(id);
    const box = layout.elements.get(id);
    if (!route || !box) return [];
    const y = route[0]!.y + position.y - box.y;
    return y === route[0]!.y ? [] : [{ id, y }];
  });
  // The heights of the arrows that are where they belong: a dropped one only once it is put.
  const arrows = new Map([...layout.routes].map(([id, route]) => [id, route[0]!.y]));
  for (const { id } of drops) arrows.delete(id);
  const frames = fragmentsOf(diagram).map(({ elementId }) => elementId);

  // From the top, so that several messages keep their order.
  return drops
    .sort((a, b) => a.y - b.y)
    .reduce((next, { id, y }) => {
      const place = placeAt(next, layout, frames, arrows, id, y);
      arrows.set(id, y);
      return moveMessage(next, id, place);
    }, diagram);
}

/** The frames of a diagram with their element ids, in the order of the file. */
function fragmentsOf(
  diagram: SequenceDiagram,
): { readonly fragment: Fragment; readonly elementId: string }[] {
  return sequenceElements(diagram).flatMap(({ elementId, path }) => {
    const value = path.reduce<unknown>(
      (at, step) => (at as Record<string | number, unknown>)[step],
      diagram,
    ) as SequenceItem;
    return path[0] === 'messages' && isFragment(value) ? [{ fragment: value, elementId }] : [];
  });
}

/**
 * The place for a message whose arrow is at the height `y`: in the innermost frame around that
 * height, behind the entries above it.
 *
 * Element ids of frames are paths and change when a message leaves the list above one, so `layout`
 * knows each frame by its id in `frames`. Moving messages keeps the frames and their order.
 */
function placeAt(
  diagram: SequenceDiagram,
  layout: SequenceDiagramLayout,
  frames: readonly string[],
  arrows: ReadonlyMap<string, number>,
  id: string,
  y: number,
): Place {
  const ids = new Map(
    fragmentsOf(diagram).map(({ fragment, elementId }, i) => [
      fragment,
      { now: elementId, shown: frames[i]! },
    ]),
  );
  const middle = (item: SequenceItem): number | undefined => {
    if (!isFragment(item)) return arrows.get(item.id);
    const box = layout.elements.get(ids.get(item)!.shown);
    return box && box.y + box.height / 2;
  };

  const within = (items: readonly SequenceItem[], place: Omit<Place, 'index'>): Place => {
    const others = items.filter((item) => isFragment(item) || item.id !== id);
    for (const item of others) {
      if (!isFragment(item)) continue;
      const { now, shown } = ids.get(item)!;
      const box = layout.elements.get(shown);
      if (!box || y <= box.y || y >= box.y + box.height) continue;
      const branch = (layout.dividers.get(shown) ?? []).filter((line) => line < y).length;
      return within(branchOf(item, branch), { fragment: now, branch });
    }
    const index = others.findIndex((item) => (middle(item) ?? -Infinity) > y);
    return { ...place, index: index < 0 ? others.length : index };
  };
  return within(diagram.messages, {});
}

const branchOf = (fragment: Fragment, branch: number): readonly SequenceItem[] =>
  branch === 0 ? fragment.messages : fragment.else![branch - 1]!.messages;
