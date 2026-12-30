// Taking a part of a sequence diagram over into the same or another one, as pure functions. Elements
// are named by their element id (`sequence/elements.ts`), see `edits.ts`.

import type { PastedPart } from '@gravionlabs/cartouche-format';
import {
  allEntries,
  freeId,
  participantsOf,
  rebuild,
  removeParticipant,
  takenIds,
  withNotes,
} from './edits';
import { sequenceElements } from './elements';
import {
  SEQUENCE_DIAGRAM_KIND,
  SEQUENCE_DIAGRAM_VERSION,
  type Fragment,
  type Note,
  type ParticipantGroup,
  type SequenceDiagram,
  type SequenceItem,
  isFragment,
  isMessage,
} from './model';

/**
 * The selected messages and fragments that no selected fragment holds, in the order of the file.
 */
export function selectedSequenceItems(
  diagram: SequenceDiagram,
  ids: readonly string[],
): { readonly item: SequenceItem; readonly elementId: string }[] {
  const selected = new Set(ids);
  const chosen = sequenceElements(diagram).flatMap(({ elementId, path }) => {
    if (path[0] !== 'messages' || !selected.has(elementId)) return [];
    const item = path.reduce<unknown>(
      (at, step) => (at as Record<string | number, unknown>)[step],
      diagram,
    ) as SequenceItem;
    return [{ item, elementId }];
  });
  const held = new Set(
    chosen.flatMap(({ item }) => (isFragment(item) ? everything(contentOf(item)) : [])),
  );
  return chosen.filter(({ item }) => !held.has(item));
}

/**
 * The selected messages, fragments and participants as a diagram of their own, or `undefined` when
 * there are none. Messages and fragments follow each other in the order of the file, with the notes
 * on their messages and the participants these need. A group comes along with those of its
 * participants that are copied. Selected notes alone are nothing to copy.
 */
export function copySequenceElements(
  diagram: SequenceDiagram,
  ids: readonly string[],
): SequenceDiagram | undefined {
  const items = selectedSequenceItems(diagram, ids).map(({ item }) => item);
  const selected = new Set(ids);
  const messages = allEntries(items);
  const copied = new Set(messages.map((message) => message.id));
  const notes = (diagram.notes ?? []).filter(
    ({ after }) => after !== undefined && copied.has(after),
  );
  const needed = new Set([...messages.flatMap(participantsOf), ...notes.flatMap(({ on }) => on)]);
  const participants = diagram.participants.filter(({ id }) => selected.has(id) || needed.has(id));
  if (items.length === 0 && participants.length === 0) return undefined;
  const groups = groupsOf(diagram, (id) =>
    participants.some((p) => p.id === id) ? id : undefined,
  );
  return {
    kind: SEQUENCE_DIAGRAM_KIND,
    version: SEQUENCE_DIAGRAM_VERSION,
    name: diagram.name,
    ...(diagram.numbered ? { numbered: true } : {}),
    participants,
    ...(groups.length > 0 ? { groups } : {}),
    messages: items,
    ...(notes.length > 0 ? { notes } : {}),
  };
}

/**
 * Removes what {@link copySequenceElements} takes of the selection: fragments with all they hold,
 * messages with their notes, and the selected participants with their messages and the notes that
 * stand at them alone.
 */
export function cutSequenceElements(
  diagram: SequenceDiagram,
  ids: readonly string[],
): SequenceDiagram {
  const chosen = new Set(selectedSequenceItems(diagram, ids).map(({ item }) => item));
  let next = diagram;
  if (chosen.size > 0) {
    const removed = new Set(allEntries([...chosen]).map((entry) => entry.id));
    const messages = rebuild(diagram.messages, (items) =>
      items.filter((item) => !chosen.has(item)),
    );
    next = withNotes(
      { ...diagram, messages },
      (diagram.notes ?? []).filter(({ after }) => after === undefined || !removed.has(after)),
    );
  }
  return diagram.participants
    .filter(({ id }) => ids.includes(id))
    .reduce((at, { id }) => removeParticipant(at, id), next);
}

/**
 * The elements of `copy` added to the diagram under new ids; `ids` are their element ids. `idOf` has
 * those that have an id in the file: participants, groups, messages and references.
 *
 * A copy without messages and fragments adds copies of its participants at the right. Otherwise a
 * participant is taken for one of the diagram with its id, else with its name; a missing one is
 * added at the right. The added participants of a group are in a new group of that name. The
 * messages and fragments go behind the last of the `selected` ones, behind the message a selected
 * note follows, or else to the end.
 */
export function pasteSequenceElements(
  diagram: SequenceDiagram,
  copy: SequenceDiagram,
  selected: readonly string[] = [],
): PastedPart<SequenceDiagram> {
  const taken = takenIds(diagram);
  // References of the copy to nothing stay as they are, so no new element may get their ids.
  const own = new Set(
    [...copy.participants, ...(copy.groups ?? []), ...allEntries(copy.messages)].map(
      ({ id }) => id,
    ),
  );
  for (const id of takenIds(copy)) if (!own.has(id)) taken.add(id);
  const take = (prefix: string): string => {
    const id = freeId(taken, prefix);
    taken.add(id);
    return id;
  };

  /** The participant of the diagram each of the copy stands for. */
  const ends = new Map<string, string>();
  if (copy.messages.length > 0) {
    const free = new Set(diagram.participants);
    const match = (by: 'id' | 'name') => {
      for (const participant of copy.participants) {
        if (ends.has(participant.id)) continue;
        const found = [...free].find((other) => other[by] === participant[by]);
        if (!found) continue;
        ends.set(participant.id, found.id);
        free.delete(found);
      }
    };
    match('id');
    match('name');
  }
  const added = copy.participants
    .filter(({ id }) => !ends.has(id))
    .map((participant) => {
      const id = take('participant');
      ends.set(participant.id, id);
      return { ...participant, id };
    });
  // Added participants follow each other in the order of the copy, so those of a group do too.
  const addedIds = new Set(added.map(({ id }) => id));
  const groupIds = new Map<string, string>();
  const groups = groupsOf(copy, (id) => {
    const end = ends.get(id);
    return end !== undefined && addedIds.has(end) ? end : undefined;
  }).map((group) => {
    const id = take('group');
    groupIds.set(group.id, id);
    return { ...group, id };
  });

  const messageIds = new Map<string, string>();
  const renewed = (items: readonly SequenceItem[]): SequenceItem[] =>
    items.map((item) => {
      if (!isFragment(item)) {
        const id = take(isMessage(item) ? 'message' : 'ref');
        messageIds.set(item.id, id);
        if (!isMessage(item)) {
          return { ...item, id, over: item.over.map((end) => ends.get(end) ?? end) };
        }
        return {
          ...item,
          id,
          from: ends.get(item.from) ?? item.from,
          to: ends.get(item.to) ?? item.to,
        };
      }
      return {
        ...item,
        messages: renewed(item.messages),
        ...(item.else
          ? {
              else: item.else.map((branch) => ({ ...branch, messages: renewed(branch.messages) })),
            }
          : {}),
      };
    });
  const items = renewed(copy.messages);
  const notes: Note[] = (copy.notes ?? []).flatMap(({ on, after, text }) => {
    const anchor = after === undefined ? undefined : messageIds.get(after);
    return anchor === undefined
      ? []
      : [{ on: on.map((end) => ends.get(end) ?? end), after: anchor, text }];
  });
  if (added.length === 0 && items.length === 0) return { diagram, ids: [], idOf: new Map() };

  let next: SequenceDiagram = {
    ...diagram,
    participants: added.length > 0 ? [...diagram.participants, ...added] : diagram.participants,
    ...(groups.length > 0 ? { groups: [...(diagram.groups ?? []), ...groups] } : {}),
    messages: items.length > 0 ? insertedAt(diagram, selected, items) : diagram.messages,
  };
  if (notes.length > 0) next = { ...next, notes: [...(diagram.notes ?? []), ...notes] };

  const pasted = new Set<unknown>([...added, ...everything(items), ...notes]);
  const ids = sequenceElements(next).flatMap(({ elementId, path }) => {
    const value = path.reduce<unknown>(
      (at, step) => (at as Record<string | number, unknown>)[step],
      next,
    );
    return pasted.has(value) ? [elementId] : [];
  });
  // A participant that was there already is not pasted.
  const addedEnds = [...ends].filter(([, id]) => addedIds.has(id));
  return { diagram: next, ids, idOf: new Map([...addedEnds, ...groupIds, ...messageIds]) };
}

/** The groups with the ids `renamed` gives their participants; without those that have none left. */
const groupsOf = (
  { groups = [] }: SequenceDiagram,
  renamed: (id: string) => string | undefined,
): ParticipantGroup[] =>
  groups.flatMap((group) => {
    const participants = group.participants.flatMap((id) => renamed(id) ?? []);
    return participants.length > 0 ? [{ ...group, participants }] : [];
  });

/** The lists of messages of the diagram with `items` at the place the selection says. */
function insertedAt(
  diagram: SequenceDiagram,
  selected: readonly string[],
  items: readonly SequenceItem[],
): readonly SequenceItem[] {
  const notes = sequenceElements(diagram).flatMap(({ elementId, path }) =>
    path[0] === 'notes' && selected.includes(elementId) ? [diagram.notes![path[1] as number]!] : [],
  );
  const anchors = notes.flatMap(({ after }) => after ?? []);
  const anchor = selectedSequenceItems(diagram, [...selected, ...anchors]).at(-1)?.item;
  if (!anchor) {
    // Only a note before the first message is selected.
    const start = notes.length > 0 && anchors.length === 0;
    return start ? [...items, ...diagram.messages] : [...diagram.messages, ...items];
  }
  return rebuild(diagram.messages, (list) => {
    const at = list.indexOf(anchor);
    return at < 0 ? list : [...list.slice(0, at + 1), ...items, ...list.slice(at + 1)];
  });
}

/** What the branches of a fragment hold. */
const contentOf = (fragment: Fragment): SequenceItem[] =>
  [fragment, ...(fragment.else ?? [])].flatMap((branch) => branch.messages);

/** The entries of a list with all they hold. */
const everything = (items: readonly SequenceItem[]): SequenceItem[] =>
  items.flatMap((item) => (isFragment(item) ? [item, ...everything(contentOf(item))] : [item]));
