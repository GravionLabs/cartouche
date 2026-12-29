// What the canvas does to a sequence diagram, as pure functions on the edits of the core. A drop
// only ever changes an order: no coordinate reaches the model.
import {
  addGroup,
  addInteractionRef,
  addMessage,
  addNote,
  changeInteractionRef,
  addParticipant,
  changeFragment,
  changeGroup,
  changeMessage,
  changeNote,
  changeParticipant,
  dissolveFragment,
  isFragment,
  isMessage,
  isRef,
  layoutSequenceDiagram,
  leaveGroup,
  moveMessage,
  orderParticipants,
  participantsOf,
  removeGroup,
  removeMessage,
  removeNote,
  removeParticipant,
  selectedSequenceItems as selectedItems,
  sequenceElements,
  wrapInFragment,
  type Fragment,
  type FragmentKind,
  type InteractionRef,
  type Message,
  type Note,
  type ParticipantGroup,
  type Place,
  type SequenceDiagram,
  type SequenceDiagramLayout,
  type SequenceEntry,
  type SequenceItem,
} from '@gravionlabs/cartouche-uml';
import type { CanvasMove, CanvasPoint } from '../../canvas/canvas-model';

export { selectedItems };

/**
 * Removes the participants, messages and notes with these element ids. A frame is dissolved and a
 * group taken apart: what they hold stays.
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
  return ids.reduce(
    (at, id) => removeMessage(removeParticipant(removeGroup(at, id), id), id),
    next,
  );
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

/** The new diagram with the id of the new group, or why there is none. */
export function groupSelection(diagram: SequenceDiagram, ids: readonly string[]): Wrapped {
  const chosen = selectedParticipants(diagram, ids);
  if (chosen.length === 0) return { refusal: 'Select the participants of the group first.' };
  const taken = diagram.groups?.find((g) => g.participants.some((id) => chosen.includes(id)));
  if (taken) {
    const member = diagram.participants.find(
      ({ id }) => chosen.includes(id) && taken.participants.includes(id),
    )!;
    return {
      refusal: `${member.name} is in the group “${taken.name}” already. Take that apart first.`,
    };
  }
  const names = new Set(diagram.groups?.map(({ name }) => name));
  let name = 'Group';
  for (let n = 2; names.has(name); n++) name = `Group ${n}`;
  const next = addGroup(diagram, { name, participants: chosen });
  if (next === diagram) {
    return { refusal: 'These participants do not stand beside each other.' };
  }
  return { diagram: next, id: next.groups!.at(-1)!.id };
}

/** The selected groups of participants. */
export const groupsAmong = (
  diagram: SequenceDiagram,
  ids: readonly string[],
): readonly ParticipantGroup[] => (diagram.groups ?? []).filter(({ id }) => ids.includes(id));

/**
 * What changed about the groups from one diagram to the next, in words for a screen reader; nothing
 * when nothing did.
 */
export function groupAnnouncement(
  before: SequenceDiagram,
  after: SequenceDiagram,
): string | undefined {
  if (before.groups === after.groups) return undefined;
  const earlier = new Map(before.groups?.map((group) => [group.id, group]));
  const later = new Map(after.groups?.map((group) => [group.id, group]));
  const here = new Set(after.participants.map(({ id }) => id));
  const namesIn = (diagram: SequenceDiagram, ids: readonly string[]) =>
    diagram.participants.filter(({ id }) => ids.includes(id)).map(({ name }) => name);
  const said: string[] = [];
  for (const [id, group] of earlier) {
    if (later.has(id)) continue;
    const stay = group.participants.some((member) => here.has(member));
    said.push(`Group ${group.name} ${stay ? 'taken apart' : 'removed'}`);
  }
  for (const [id, group] of later) {
    const old = earlier.get(id);
    if (!old) {
      const members = namesIn(after, group.participants).join(', ');
      said.push(`Group ${group.name} made of ${members}`);
      continue;
    }
    if (old.name !== group.name) said.push(`Group ${old.name} renamed to ${group.name}`);
    if (old.color !== group.color) {
      said.push(`Color of group ${group.name}: ${group.color ?? 'default'}`);
    }
    const joined = group.participants.filter((member) => !old.participants.includes(member));
    const left = old.participants.filter(
      (member) => !group.participants.includes(member) && here.has(member),
    );
    for (const name of namesIn(after, joined)) said.push(`${name} joined group ${group.name}`);
    for (const name of namesIn(after, left)) said.push(`${name} left group ${group.name}`);
  }
  return said.length > 0 ? said.join('. ') : undefined;
}

/**
 * Where a new note goes for this selection: at the selected participant, after the selected message
 * or reference, or both. A message alone takes the note at its sender, a reference at the first of
 * its participants.
 */
export function notePlace(
  diagram: SequenceDiagram,
  ids: readonly string[],
): Pick<Note, 'on' | 'after'> | undefined {
  const participants = diagram.participants.filter(({ id }) => ids.includes(id));
  const messages = itemsOf(diagram)
    .map(({ item }) => item)
    .filter((item): item is SequenceEntry => !isFragment(item) && ids.includes(item.id));
  if (participants.length + messages.length !== ids.length) return undefined;
  if (participants.length > 1 || messages.length > 1) return undefined;
  const after = messages[0]?.id;
  const on = participants[0]?.id ?? (messages[0] && participantsOf(messages[0])[0]);
  if (on === undefined || !diagram.participants.some(({ id }) => id === on)) return undefined;
  return after === undefined ? { on: [on] } : { on: [on], after };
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
 * across, which also says in which group the dropped ones are, a message the place among the messages
 * that its height says.
 */
export function dropNodes(diagram: SequenceDiagram, moves: readonly CanvasMove[]): SequenceDiagram {
  const layout = layoutSequenceDiagram(diagram);
  const participants = reorderParticipants(diagram, layout, moves);
  return dropMessages(leaveBoxes(diagram, participants, layout, moves), layout, moves);
}

/**
 * A participant dropped beyond the box of its group leaves it, also where it has passed nobody, so
 * long as some of the group stayed where they were. `layout` is that of `before`.
 */
function leaveBoxes(
  before: SequenceDiagram,
  after: SequenceDiagram,
  layout: SequenceDiagramLayout,
  moves: readonly CanvasMove[],
): SequenceDiagram {
  const moved = new Map(
    moves.flatMap(({ id, position }) => {
      const box = layout.elements.get(id);
      return box ? [[id, position.x + box.width / 2] as const] : [];
    }),
  );
  return (before.groups ?? []).reduce((next, { id, participants }) => {
    const box = layout.elements.get(id);
    if (!box || participants.every((member) => moved.has(member))) return next;
    // The outermost first: only the one at the edge can leave.
    const out = participants
      .flatMap((member) => {
        const center = moved.get(member);
        if (center === undefined) return [];
        const beyond = Math.max(box.x - center, center - box.x - box.width);
        return beyond > 0 ? [{ member, beyond }] : [];
      })
      .sort((a, b) => b.beyond - a.beyond);
    return out.reduce((at, { member }) => leaveGroup(at, member), next);
  }, after);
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
  const order = centers.sort((a, b) => a.x - b.x).map(({ id }) => id);
  return orderParticipants(
    diagram,
    order,
    order.filter((id) => moved.has(id)),
  );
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
  // The heights of the arrows and references that are where they belong: a dropped one only once it
  // is put.
  const arrows = heightsOf(diagram, layout);
  const drops = moves.flatMap(({ id, position }) => {
    const height = arrows.get(id);
    const box = layout.elements.get(id);
    if (height === undefined || !box) return [];
    const y = height + position.y - box.y;
    return y === height ? [] : [{ id, y }];
  });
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

/** The height that orders each entry: that of the arrow of a message, the middle of a reference. */
function heightsOf(diagram: SequenceDiagram, layout: SequenceDiagramLayout): Map<string, number> {
  const heights = new Map([...layout.routes].map(([id, route]) => [id, route[0]!.y]));
  for (const { id } of entriesIn(diagram.messages).filter(isRef)) {
    const box = layout.elements.get(id);
    if (box) heights.set(id, box.y + box.height / 2);
  }
  return heights;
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

/** A participant, or another one, with a name no participant has. */
export function addNewParticipant(diagram: SequenceDiagram): {
  diagram: SequenceDiagram;
  id?: string;
} {
  const names = new Set(diagram.participants.map(({ name }) => name));
  let name = 'Participant';
  for (let n = 2; names.has(name); n++) name = `Participant${n}`;
  const next = addParticipant(diagram, { name, kind: 'participant' });
  return { diagram: next, id: next.participants.at(-1)?.id };
}

/** The selected participants, from left to right. */
export function selectedParticipants(
  diagram: SequenceDiagram,
  ids: readonly string[],
): readonly string[] {
  return diagram.participants.flatMap(({ id }) => (ids.includes(id) ? [id] : []));
}

/** A new reference over these participants, at the end, and its id; nothing for none. */
export function addNewRef(
  diagram: SequenceDiagram,
  over: readonly string[],
): { diagram: SequenceDiagram; id?: string } {
  const next = addInteractionRef(diagram, { ref: 'Interaction', over });
  if (next === diagram) return { diagram };
  return { diagram: next, id: refsIn(next.messages).at(-1)!.id };
}

/** The sender and receiver of a new message. */
export interface Ends {
  readonly from: string;
  readonly to: string;
}

/** A new synchronous message at a place, and its id; nothing changes for an unknown end. */
export function createMessage(
  diagram: SequenceDiagram,
  { from, to }: Ends,
  text: string,
  place: Place,
): { diagram: SequenceDiagram; id?: string } {
  const next = addMessage(diagram, { from, to, kind: 'sync', text: text.trim() }, place);
  if (next === diagram) return { diagram };
  const known = new Set(messagesIn(diagram.messages).map(({ id }) => id));
  return { diagram: next, id: messagesIn(next.messages).find(({ id }) => !known.has(id))?.id };
}

/**
 * The name of a participant or group, the text of a message, reference or note, or the first
 * condition of a frame. A participant and a group keep their name and a reference its text rather
 * than getting an empty one.
 */
export function renameElement(diagram: SequenceDiagram, id: string, text: string): SequenceDiagram {
  const value = text.trim();
  if (diagram.participants.some((p) => p.id === id)) {
    return changeParticipant(diagram, id, { name: value });
  }
  if (diagram.groups?.some((g) => g.id === id)) {
    return changeGroup(diagram, id, { name: value });
  }
  if (notesOf(diagram).some(({ elementId }) => elementId === id)) {
    return changeNote(diagram, id, { text: value });
  }
  if (fragmentsOf(diagram).some(({ elementId }) => elementId === id)) {
    return changeFragment(diagram, id, { label: value });
  }
  if (refsIn(diagram.messages).some((ref) => ref.id === id)) {
    return changeInteractionRef(diagram, id, { ref: value });
  }
  return changeMessage(diagram, id, { text: value });
}

/** How far below the end of a lifeline a message can still be dropped on it. */
export const LIFELINE_REACH = 40;
/** How far beside a lifeline a point still means it. */
const LIFELINE_NEAR = 32;

/** The participant whose lifeline is at this point of the diagram. */
export function lifelineAt(layout: SequenceDiagramLayout, point: CanvasPoint): string | undefined {
  let found: { id: string; far: number } | undefined;
  for (const [id, { x, top, bottom }] of layout.lifelines) {
    const far = Math.abs(point.x - x);
    if (far > LIFELINE_NEAR || point.y < top || point.y > bottom + LIFELINE_REACH) continue;
    if (!found || far < found.far) found = { id, far };
  }
  return found?.id;
}

/** The place among the messages for a new one whose arrow is at this height. */
export function placeAtHeight(diagram: SequenceDiagram, y: number): Place {
  const layout = layoutSequenceDiagram(diagram);
  const frames = fragmentsOf(diagram).map(({ elementId }) => elementId);
  const arrows = heightsOf(diagram, layout);
  // No message has an empty id, so none is left out.
  return placeAt(diagram, layout, frames, arrows, '', y);
}

/** A place between two rows, where a message can be added. */
export interface Gap {
  readonly place: Place & { readonly index: number };
  /** The height in the diagram. */
  readonly y: number;
  /**
   * The ends offered for a message here: the answer to the one before, if there is one between
   * participants.
   */
  readonly ends: Ends;
}

/** Half of the room between two rows. */
const HALF_ROW = 8;

/** Where messages can be added: before and after the entries of every list. */
export function gapsOf(diagram: SequenceDiagram, layout: SequenceDiagramLayout): readonly Gap[] {
  const [first, second = first] = diagram.participants;
  if (!first || !second) return [];
  const ids = new Map(fragmentsOf(diagram).map(({ fragment, elementId }) => [fragment, elementId]));
  const notes = notesOf(diagram);
  const gaps: Gap[] = [];
  const usual: Ends = { from: first.id, to: second.id };
  const participants = new Set(diagram.participants.map(({ id }) => id));

  /** The height an entry takes; undefined for one that has no place. */
  const extent = (item: SequenceItem): { top: number; bottom: number } | undefined => {
    if (isFragment(item)) {
      const box = layout.elements.get(ids.get(item)!);
      return box && { top: box.y, bottom: box.y + box.height };
    }
    const box = layout.elements.get(item.id);
    if (!box) return undefined;
    const below = notes
      .filter(({ note }) => note.after === item.id)
      .flatMap(({ elementId }) => {
        const rect = layout.elements.get(elementId);
        return rect ? [rect.y + rect.height] : [];
      });
    const arrow = layout.routes.get(item.id)?.at(-1)!.y ?? box.y + box.height;
    return { top: box.y, bottom: Math.max(arrow, ...below) };
  };

  const walk = (
    items: readonly SequenceItem[],
    list: Omit<Place, 'index'>,
    empty: number,
  ): void => {
    let ends = usual;
    let bottom: number | undefined;
    items.forEach((item, index) => {
      const at = extent(item);
      if (at) {
        gaps.push({ place: { ...list, index }, y: at.top - HALF_ROW, ends });
        bottom = at.bottom;
      }
      if (isRef(item)) {
        ends = usual;
        return;
      }
      if (!isFragment(item)) {
        const answerable = participants.has(item.from) && participants.has(item.to);
        ends = answerable ? { from: item.to, to: item.from } : usual;
        return;
      }
      const elementId = ids.get(item)!;
      const box = layout.elements.get(elementId)!;
      const lines = [...(layout.dividers.get(elementId) ?? []), box.y + box.height];
      [item, ...(item.else ?? [])].forEach(({ messages }, branch) =>
        walk(messages, { fragment: elementId, branch }, lines[branch]! - HALF_ROW),
      );
    });
    const y = bottom === undefined ? empty : bottom + HALF_ROW;
    gaps.push({ place: { ...list, index: items.length }, y, ends });
  };

  const heads = Math.max(...[...layout.lifelines.values()].map(({ top }) => top));
  walk(diagram.messages, {}, heads + 2 * HALF_ROW);
  return gaps;
}

/** All messages and references in the order of the file. */
export const entriesIn = (items: readonly SequenceItem[]): SequenceEntry[] =>
  everything(items).filter((item): item is SequenceEntry => !isFragment(item));

/** All messages in the order of the file. */
export const messagesIn = (items: readonly SequenceItem[]): Message[] =>
  entriesIn(items).filter(isMessage);

/** All references in the order of the file. */
export const refsIn = (items: readonly SequenceItem[]): InteractionRef[] =>
  entriesIn(items).filter(isRef);
