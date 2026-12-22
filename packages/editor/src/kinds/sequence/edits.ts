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
  // From the top, so that several messages keep their order.
  return [...moves]
    .sort((a, b) => a.position.y - b.position.y)
    .reduce((next, move) => dropMessage(next, layout, move), participants);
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

/** `layout` is that of the diagram as it was shown when the message was dragged. */
function dropMessage(
  diagram: SequenceDiagram,
  layout: SequenceDiagramLayout,
  { id, position }: CanvasMove,
): SequenceDiagram {
  const route = layout.routes.get(id);
  const box = layout.elements.get(id);
  if (!route || !box) return diagram;
  const y = route[0]!.y + position.y - box.y;
  if (y === route[0]!.y) return diagram;
  return moveMessage(diagram, id, placeAt(diagram, layout, id, y));
}

/**
 * The place for a message whose arrow is at the height `y`: in the innermost frame around that
 * height, behind the entries above it.
 */
export function placeAt(
  diagram: SequenceDiagram,
  layout: SequenceDiagramLayout,
  id: string,
  y: number,
): Place {
  // The layout knows the diagram it was made from; a fragment is found again by its identity.
  const elementIds = new Map<unknown, string>(
    sequenceElements(diagram).map(({ elementId, path }) => [
      path.reduce<unknown>(
        (value, step) => (value as Record<string | number, unknown>)[step],
        diagram,
      ),
      elementId,
    ]),
  );
  const middle = (item: SequenceItem): number | undefined => {
    if (!isFragment(item)) return layout.routes.get(item.id)?.[0]?.y;
    const box = layout.elements.get(elementIds.get(item)!);
    return box && box.y + box.height / 2;
  };

  const within = (items: readonly SequenceItem[], place: Omit<Place, 'index'>): Place => {
    const others = items.filter((item) => isFragment(item) || item.id !== id);
    for (const item of others) {
      if (!isFragment(item)) continue;
      const fragment = elementIds.get(item)!;
      const box = layout.elements.get(fragment);
      if (!box || y <= box.y || y >= box.y + box.height) continue;
      const branch = (layout.dividers.get(fragment) ?? []).filter((line) => line < y).length;
      return within(branchOf(item, branch), { fragment, branch });
    }
    const index = others.findIndex((item) => (middle(item) ?? -Infinity) > y);
    return { ...place, index: index < 0 ? others.length : index };
  };
  return within(diagram.messages, {});
}

const branchOf = (fragment: Fragment, branch: number): readonly SequenceItem[] =>
  branch === 0 ? fragment.messages : fragment.else![branch - 1]!.messages;
