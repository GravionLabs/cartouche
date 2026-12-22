// What the canvas does to a sequence diagram, as pure functions on the edits of the core. A drop
// only ever changes an order: no coordinate reaches the model.
import {
  addNote,
  dissolveFragment,
  isFragment,
  layoutSequenceDiagram,
  moveMessage,
  moveParticipant,
  removeMessage,
  removeNote,
  removeParticipant,
  sequenceElements,
  wrapInFragment,
  type Fragment,
  type FragmentKind,
  type Message,
  type Note,
  type Place,
  type SequenceDiagram,
  type SequenceDiagramLayout,
  type SequenceItem,
} from '@gravionlabs/cartouche-uml';
import type { CanvasMove } from '../../canvas/canvas-model';

/**
 * Removes the participants, messages and notes with these element ids. A frame is dissolved: what it
 * holds stays.
 */
export function removeElements(diagram: SequenceDiagram, ids: readonly string[]): SequenceDiagram {
  // The ids of frames and notes are paths: they are read before anything changes.
  const notes = notesOf(diagram).filter(({ elementId }) => ids.includes(elementId));
  const frames = fragmentsOf(diagram).map(({ elementId }) => elementId);
  // From the last one, so that the paths of those before stay as they are.
  let next = notes.reduceRight((at, { elementId }) => removeNote(at, elementId), diagram);
  next = frames
    .filter((id) => ids.includes(id))
    .reduceRight((at, id) => dissolveFragment(at, id), next);
  return ids.reduce((at, id) => removeMessage(removeParticipant(at, id), id), next);
}

/** The new diagram with the element id of the new frame, or why there is none. */
export type Wrapped =
  | { readonly diagram: SequenceDiagram; readonly id: string }
  | { readonly refusal: string };

/** Puts a frame around the selected messages and frames; what a selected frame holds goes with it. */
export function wrapSelection(
  diagram: SequenceDiagram,
  ids: readonly string[],
  fragment: FragmentKind,
): Wrapped {
  const chosen = selectedItems(diagram, ids);
  if (chosen.length === 0) return { refusal: 'Select the messages for the fragment first.' };
  const next = wrapInFragment(
    diagram,
    chosen.map(({ elementId }) => elementId),
    { fragment },
  );
  if (next === diagram) {
    return {
      refusal:
        'These messages do not follow each other. Select neighbors of the same fragment and branch.',
    };
  }
  const first = chosen[0]!.item;
  const made = fragmentsOf(next).find(({ fragment }) => fragment.messages.includes(first))!;
  return { diagram: next, id: made.elementId };
}

/** The selected messages and frames that no selected frame holds, in the order of the file. */
export function selectedItems(
  diagram: SequenceDiagram,
  ids: readonly string[],
): { readonly item: SequenceItem; readonly elementId: string }[] {
  const items = itemsOf(diagram);
  const chosen = items.filter(({ elementId }) => ids.includes(elementId));
  const held = new Set(
    chosen.flatMap(({ item }) =>
      isFragment(item)
        ? [item, ...(item.else ?? [])].flatMap((branch) => everything(branch.messages))
        : [],
    ),
  );
  return chosen.filter(({ item }) => !held.has(item));
}

/**
 * Where a new note goes for this selection: at the selected participant, after the selected message,
 * or both. A message alone takes the note at its sender.
 */
export function notePlace(
  diagram: SequenceDiagram,
  ids: readonly string[],
): Pick<Note, 'on' | 'after'> | undefined {
  const participants = diagram.participants.filter(({ id }) => ids.includes(id));
  const messages = itemsOf(diagram)
    .map(({ item }) => item)
    .filter((item): item is Message => !isFragment(item) && ids.includes(item.id));
  if (participants.length + messages.length !== ids.length) return undefined;
  if (participants.length > 1 || messages.length > 1) return undefined;
  const after = messages[0]?.id;
  const on = participants[0]?.id ?? messages[0]?.from;
  if (on === undefined || !diagram.participants.some(({ id }) => id === on)) return undefined;
  return after === undefined ? { on } : { on, after };
}

/** `addNote` of the core for the selection; the diagram itself without a place or a text. */
export function addNoteAt(
  diagram: SequenceDiagram,
  ids: readonly string[],
  text: string,
): SequenceDiagram {
  const place = notePlace(diagram, ids);
  return place && text.trim() ? addNote(diagram, { ...place, text: text.trim() }) : diagram;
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
export function fragmentsOf(
  diagram: SequenceDiagram,
): { readonly fragment: Fragment; readonly elementId: string }[] {
  return itemsOf(diagram).flatMap(({ item, elementId }) =>
    isFragment(item) ? [{ fragment: item, elementId }] : [],
  );
}

/** The notes of a diagram with their element ids, in the order of the file. */
export function notesOf(
  diagram: SequenceDiagram,
): { readonly note: Note; readonly elementId: string }[] {
  return sequenceElements(diagram).flatMap(({ elementId, path }) =>
    path[0] === 'notes' ? [{ note: diagram.notes![path[1] as number]!, elementId }] : [],
  );
}

/** The messages and frames with their element ids, each frame before what it holds. */
function itemsOf(
  diagram: SequenceDiagram,
): { readonly item: SequenceItem; readonly elementId: string }[] {
  return sequenceElements(diagram).flatMap(({ elementId, path }) => {
    if (path[0] !== 'messages') return [];
    const item = path.reduce<unknown>(
      (at, step) => (at as Record<string | number, unknown>)[step],
      diagram,
    ) as SequenceItem;
    return [{ item, elementId }];
  });
}

/** The entries of a list with all they hold. */
const everything = (items: readonly SequenceItem[]): SequenceItem[] =>
  items.flatMap((item) =>
    isFragment(item)
      ? [item, ...[item, ...(item.else ?? [])].flatMap((branch) => everything(branch.messages))]
      : [item],
  );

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
