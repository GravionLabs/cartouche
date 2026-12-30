// The changes of a sequence diagram as pure functions. Each returns a new diagram and leaves its
// input unchanged; when nothing changes, e.g. for an unknown id, it returns the diagram it got.
// Participants and messages are named by their id, fragments and notes by their element id
// (`sequence/elements.ts`), which holds only for the diagram it was made from.

import { annotationIds, formatPath, type DocumentPath } from '@gravionlabs/cartouche-format';
import { sequenceElements } from './elements';
import {
  type Branch,
  type Fragment,
  type InteractionRef,
  type Message,
  type Note,
  type Participant,
  type ParticipantGroup,
  type SequenceDiagram,
  type SequenceEntry,
  type SequenceItem,
  covered,
  isFragment,
  isMessage,
  isRef,
} from './model';

/** Fields to set; a field set to `undefined` is removed, unless the element needs it. */
export type SequenceChanges<T> = { readonly [K in keyof T]?: T[K] | undefined };

export type NewParticipant = Omit<Participant, 'id'>;
export type NewMessage = Omit<Message, 'id'>;
export type NewInteractionRef = Omit<InteractionRef, 'id'>;
export type NewFragment = Pick<Fragment, 'fragment' | 'label'>;
export type NewGroup = Omit<ParticipantGroup, 'id'>;

/** Where an entry goes in the lists of messages. */
export interface Place {
  /** The element id of a fragment; absent for the top list. */
  readonly fragment?: string;
  /** 0, or absent, for the messages of the fragment itself; `n` for its `else[n - 1]`. */
  readonly branch?: number;
  /** The position in the list; absent for its end. */
  readonly index?: number;
}

/** Switches the numbers of the messages on or off. */
export function setSequenceNumbered(diagram: SequenceDiagram, numbered: boolean): SequenceDiagram {
  if ((diagram.numbered ?? false) === numbered) return diagram;
  const { numbered: _, ...rest } = diagram;
  return numbered ? { ...rest, numbered } : rest;
}

export function addParticipant(diagram: SequenceDiagram, fields: NewParticipant): SequenceDiagram {
  const { name, kind } = fields;
  if (!name) return diagram;
  const added: Participant = { id: newId(diagram, 'participant'), name, kind };
  return { ...diagram, participants: [...diagram.participants, added] };
}

export function changeParticipant(
  diagram: SequenceDiagram,
  id: string,
  changes: SequenceChanges<NewParticipant>,
): SequenceDiagram {
  const participants = diagram.participants.map((p) =>
    p.id === id ? changed(p, changes, ['name', 'kind'], ['name', 'kind']) : p,
  );
  return same(participants, diagram.participants) ? diagram : { ...diagram, participants };
}

/**
 * Removes the participant with its messages. A reference, note or group keeps its other participants,
 * if it has any.
 */
export function removeParticipant(diagram: SequenceDiagram, id: string): SequenceDiagram {
  const participants = diagram.participants.filter((p) => p.id !== id);
  if (participants.length === diagram.participants.length) return diagram;
  const messages = rebuild(diagram.messages, (items) => {
    const next = items.flatMap((item): SequenceItem[] => {
      if (isFragment(item)) return [item];
      if (isMessage(item)) return item.from === id || item.to === id ? [] : [item];
      if (!item.over.includes(id)) return [item];
      const over = item.over.filter((other) => other !== id);
      return over.length > 0 ? [{ ...item, over }] : [];
    });
    return same(items, next) ? items : next;
  });
  const notes = diagram.notes?.flatMap((note): Note[] => {
    if (!note.on.includes(id)) return [note];
    const on = note.on.filter((other) => other !== id);
    return on.length > 0 ? [{ ...note, on }] : [];
  });
  const groups = diagram.groups?.flatMap((group): ParticipantGroup[] => {
    if (!group.participants.includes(id)) return [group];
    const left = group.participants.filter((other) => other !== id);
    return left.length > 0 ? [{ ...group, participants: left }] : [];
  });
  return reanchored(diagram, withGroups({ ...diagram, participants, messages }, groups), notes);
}

/**
 * Groups these participants. Nothing changes unless there is a name, all of them are participants
 * that stand beside each other, and none is in a group already.
 */
export function addGroup(diagram: SequenceDiagram, fields: NewGroup): SequenceDiagram {
  const { name, color } = fields;
  const chosen = new Set(fields.participants);
  const at = diagram.participants.flatMap(({ id }, i) => (chosen.has(id) ? [i] : []));
  const beside =
    at.length === chosen.size && at.length > 0 && at.at(-1)! - at[0]! === at.length - 1;
  const grouped = diagram.groups?.some((g) => g.participants.some((id) => chosen.has(id)));
  if (!name || !beside || grouped) return diagram;
  const participants = at.map((i) => diagram.participants[i]!.id);
  const added = { id: newId(diagram, 'group'), name, ...(color && { color }), participants };
  return withGroups(diagram, [...(diagram.groups ?? []), added]);
}

/** A group keeps its name rather than getting an empty one. */
export function changeGroup(
  diagram: SequenceDiagram,
  id: string,
  changes: SequenceChanges<Omit<NewGroup, 'participants'>>,
): SequenceDiagram {
  const before = diagram.groups ?? [];
  const groups = before.map((g) =>
    g.id === id ? changed(g, changes, ['name', 'color'], ['name']) : g,
  );
  return same(groups, before) ? diagram : withGroups(diagram, groups);
}

/** Takes the group apart; its participants stay. */
export function removeGroup(diagram: SequenceDiagram, id: string): SequenceDiagram {
  const before = diagram.groups ?? [];
  const groups = before.filter((g) => g.id !== id);
  return groups.length === before.length ? diagram : withGroups(diagram, groups);
}

/**
 * Takes a participant at the edge of its group out of it, so that the others still stand beside
 * each other; one between others stays in. A group goes with its last participant.
 */
export function leaveGroup(diagram: SequenceDiagram, participantId: string): SequenceDiagram {
  const group = diagram.groups?.find((g) => g.participants.includes(participantId));
  if (!group) return diagram;
  const members = covered(diagram.participants, group.participants).map(({ id }) => id);
  if (members[0] !== participantId && members.at(-1) !== participantId) return diagram;
  const left = group.participants.filter((id) => id !== participantId);
  return withGroups(
    diagram,
    diagram.groups!.flatMap((g) =>
      g !== group ? [g] : left.length > 0 ? [{ ...g, participants: left }] : [],
    ),
  );
}

/** Puts the participant at this position from the left; {@link orderParticipants} says in which group. */
export function moveParticipant(
  diagram: SequenceDiagram,
  id: string,
  index: number,
): SequenceDiagram {
  const moved = diagram.participants.find((p) => p.id === id);
  if (!moved) return diagram;
  const others = diagram.participants.filter((p) => p !== moved);
  const order = insert(others, moved, index).map((p) => p.id);
  return orderParticipants(diagram, order, [id]);
}

/**
 * Puts the participants in the order of these ids, which has to name each of them once. Those in
 * `moved` were taken to another place, and that place says in which group they are now, so that the
 * participants of a group always stand beside each other:
 *
 * - between two participants of a group that were not moved, in that group;
 * - else in their own group, as long as they stand beside a participant of it, or all of it moved:
 *   it is then where its first participant is;
 * - else in none.
 *
 * A group that loses its last participant is removed.
 */
export function orderParticipants(
  diagram: SequenceDiagram,
  order: readonly string[],
  moved: readonly string[],
): SequenceDiagram {
  const byId = new Map(diagram.participants.map((p) => [p.id, p]));
  const participants = [...new Set(order)].flatMap((id) => byId.get(id) ?? []);
  if (participants.length !== byId.size || same(participants, diagram.participants)) return diagram;
  const next = { ...diagram, participants };
  if (!diagram.groups) return next;

  const ids = participants.map(({ id }) => id);
  const groupOf = groupsAfterMove(diagram.groups, ids, new Set(moved));
  const groups = diagram.groups.flatMap((group): ParticipantGroup[] => {
    const { participants: before } = group;
    const stay = before.filter((id) => !groupOf.has(id) || groupOf.get(id) === group.id);
    const join = ids.filter((id) => groupOf.get(id) === group.id && !before.includes(id));
    if (join.length === 0 && stay.length === before.length) return [group];
    const after = [...stay, ...join];
    return after.length > 0 ? [{ ...group, participants: after }] : [];
  });
  return withGroups(next, groups);
}

/** The id of the group each moved participant is in afterwards, `undefined` for none. */
function groupsAfterMove(
  groups: readonly ParticipantGroup[],
  order: readonly string[],
  moved: ReadonlySet<string>,
): ReadonlyMap<string, string | undefined> {
  const own = new Map<string, string>();
  for (const { id, participants } of groups) {
    for (const member of participants) if (!own.has(member)) own.set(member, id);
  }
  const settled = new Map<string, string | undefined>();
  const stayed = order.filter((id) => !moved.has(id));
  for (const id of stayed) settled.set(id, own.get(id));

  let before = 0;
  for (const id of order) {
    if (!moved.has(id)) {
      before += 1;
      continue;
    }
    const [left, right] = [stayed[before - 1], stayed[before]];
    const around = left === undefined ? undefined : own.get(left);
    if (around !== undefined && right !== undefined && own.get(right) === around) {
      settled.set(id, around);
    }
  }
  const present = new Set(settled.values());
  for (const id of order) {
    const group = own.get(id);
    if (settled.has(id) || group === undefined || present.has(group)) continue;
    settled.set(id, group);
    present.add(group);
  }
  for (const line of [order, [...order].reverse()]) {
    line.forEach((id, i) => {
      const group = own.get(id);
      if (settled.has(id) || group === undefined || i === 0) return;
      if (settled.get(line[i - 1]!) === group) settled.set(id, group);
    });
  }
  return new Map([...moved].map((id) => [id, settled.get(id)]));
}

/** Both ends have to be participants of the diagram. */
export function addMessage(
  diagram: SequenceDiagram,
  fields: NewMessage,
  place: Place = {},
): SequenceDiagram {
  const { from, to, kind } = fields;
  if (!isParticipant(diagram, from) || !isParticipant(diagram, to)) return diagram;
  const added = changed<Message>(
    { id: newId(diagram, 'message'), from, to, kind },
    fields,
    MESSAGE_FIELDS,
    MESSAGE_REQUIRED,
  );
  return inserted(diagram, added, place);
}

/** A new end has to be a participant of the diagram. */
export function changeMessage(
  diagram: SequenceDiagram,
  id: string,
  changes: SequenceChanges<NewMessage>,
): SequenceDiagram {
  const unknown = [changes.from, changes.to].some((end) => end && !isParticipant(diagram, end));
  if (unknown) return diagram;
  const messages = rebuild(diagram.messages, (items) =>
    items.map((item) =>
      isMessage(item) && item.id === id
        ? changed(item, changes, MESSAGE_FIELDS, MESSAGE_REQUIRED)
        : item,
    ),
  );
  return messages === diagram.messages ? diagram : { ...diagram, messages };
}

/** Every participant of `over` has to be one of the diagram, and there has to be one. */
export function addInteractionRef(
  diagram: SequenceDiagram,
  fields: NewInteractionRef,
  place: Place = {},
): SequenceDiagram {
  const { ref, over, file } = fields;
  if (!ref || over.length === 0 || !over.every((id) => isParticipant(diagram, id))) return diagram;
  const id = newId(diagram, 'ref');
  const listed = [...new Set(over)];
  const added: InteractionRef = file ? { id, ref, over: listed, file } : { id, ref, over: listed };
  return inserted(diagram, added, place);
}

/**
 * A participant that is new in `over` has to be one of the diagram; an empty `over` changes nothing.
 */
export function changeInteractionRef(
  diagram: SequenceDiagram,
  id: string,
  changes: SequenceChanges<NewInteractionRef>,
): SequenceDiagram {
  const messages = rebuild(diagram.messages, (items) => {
    const next = items.map((item) => {
      if (!isRef(item) || item.id !== id) return item;
      const { over, ...rest } = changes;
      const result = changed(item, rest, ['ref', 'file'], ['ref']);
      const listed = relisted(diagram, item.over, over);
      return listed ? { ...result, over: listed } : result;
    });
    return same(items, next) ? items : next;
  });
  return messages === diagram.messages ? diagram : { ...diagram, messages };
}

/** Removes a message or reference. Notes anchored to it move to the one before it. */
export function removeMessage(diagram: SequenceDiagram, id: string): SequenceDiagram {
  const messages = rebuild(diagram.messages, (items) =>
    items.filter((item) => isFragment(item) || item.id !== id),
  );
  if (messages === diagram.messages) return diagram;
  return reanchored(diagram, { ...diagram, messages }, diagram.notes);
}

/**
 * Moves the message or reference to a place, also into or out of fragments; the index counts without the message
 * itself. Its notes go with it.
 */
export function moveMessage(diagram: SequenceDiagram, id: string, place: Place): SequenceDiagram {
  const moved = allEntries(diagram.messages).find((entry) => entry.id === id);
  if (!moved) return diagram;
  const target = targetOf(diagram, place);
  if (!target) return diagram;
  const messages = rebuild(diagram.messages, (items, owner, branch) => {
    const rest = items.filter((item) => item !== moved);
    return owner === target.owner && branch === target.branch
      ? insert(rest, moved, place.index ?? rest.length)
      : rest;
  });
  return messages === diagram.messages ? diagram : { ...diagram, messages };
}

/** Adds an empty fragment; `wrapInFragment` puts one around entries that are there. */
export function addFragment(
  diagram: SequenceDiagram,
  fields: NewFragment,
  place: Place = {},
): SequenceDiagram {
  return inserted(diagram, newFragment(fields, []), place);
}

export function changeFragment(
  diagram: SequenceDiagram,
  elementId: string,
  changes: SequenceChanges<NewFragment>,
): SequenceDiagram {
  return updateFragment(diagram, elementId, (fragment) =>
    changed(fragment, changes, ['fragment', 'label'], ['fragment']),
  );
}

/** Removes the fragment with all it holds. */
export function removeFragment(diagram: SequenceDiagram, elementId: string): SequenceDiagram {
  const found = fragmentOf(diagram, elementId);
  if (!found) return diagram;
  const messages = rebuild(diagram.messages, (items) => items.filter((item) => item !== found));
  return reanchored(diagram, { ...diagram, messages }, diagram.notes);
}

/** Removes the frame only: the entries of all its branches take its place, in their order. */
export function dissolveFragment(diagram: SequenceDiagram, elementId: string): SequenceDiagram {
  const found = fragmentOf(diagram, elementId);
  if (!found) return diagram;
  const messages = rebuild(diagram.messages, (items) => {
    // `rebuild` has already copied a fragment around a change, never the dissolved one.
    const at = items.indexOf(found);
    if (at < 0) return items;
    const content = [found, ...(found.else ?? [])].flatMap((branch) => branch.messages);
    return [...items.slice(0, at), ...content, ...items.slice(at + 1)];
  });
  return { ...diagram, messages };
}

/**
 * Puts a new fragment around messages and fragments, named by element id. They have to follow each
 * other in one list; otherwise nothing changes.
 */
export function wrapInFragment(
  diagram: SequenceDiagram,
  elementIds: readonly string[],
  fields: NewFragment,
): SequenceDiagram {
  const chosen = new Set(elementIds.map((id) => itemOf(diagram, id)));
  if (chosen.size === 0 || chosen.has(undefined)) return diagram;
  const messages = rebuild(diagram.messages, (items) => {
    const first = items.findIndex((item) => chosen.has(item));
    if (first < 0) return items;
    const run = items.slice(first, first + chosen.size);
    if (run.length < chosen.size || !run.every((item) => chosen.has(item))) return items;
    return [
      ...items.slice(0, first),
      newFragment(fields, run),
      ...items.slice(first + chosen.size),
    ];
  });
  return messages === diagram.messages ? diagram : { ...diagram, messages };
}

/** Adds an empty further branch at the end. */
export function addBranch(
  diagram: SequenceDiagram,
  elementId: string,
  label?: string,
): SequenceDiagram {
  return updateFragment(diagram, elementId, (fragment) => ({
    ...fragment,
    else: [...(fragment.else ?? []), label ? { label, messages: [] } : { messages: [] }],
  }));
}

/** `index` counts the further branches, those of `else`. */
export function changeBranch(
  diagram: SequenceDiagram,
  elementId: string,
  index: number,
  changes: SequenceChanges<Pick<Branch, 'label'>>,
): SequenceDiagram {
  return updateFragment(diagram, elementId, (fragment) => {
    const before = fragment.else ?? [];
    const after = before.map((b, i) => (i === index ? changed(b, changes, ['label'], []) : b));
    return same(before, after) ? fragment : { ...fragment, else: after };
  });
}

/** Removes the branch `else[index]` with all it holds. */
export function removeBranch(
  diagram: SequenceDiagram,
  elementId: string,
  index: number,
): SequenceDiagram {
  const next = updateFragment(diagram, elementId, (fragment) => {
    const before = fragment.else ?? [];
    const after = before.filter((_, i) => i !== index);
    if (after.length === before.length) return fragment;
    const { else: _, ...rest } = fragment;
    return after.length > 0 ? { ...rest, else: after } : rest;
  });
  return next === diagram ? diagram : reanchored(diagram, next, next.notes);
}

/**
 * Every participant of `on` has to be one of the diagram, there has to be one, and `after`, if given,
 * has to be a message.
 */
export function addNote(diagram: SequenceDiagram, fields: Note): SequenceDiagram {
  const { on, after, text } = fields;
  const known = on.length > 0 && on.every((id) => isParticipant(diagram, id));
  if (!text || !known || !isAnchor(diagram, after)) return diagram;
  const listed = [...new Set(on)];
  const added: Note = after ? { on: listed, after, text } : { on: listed, text };
  return { ...diagram, notes: [...(diagram.notes ?? []), added] };
}

/**
 * A participant that is new in `on` has to be one of the diagram; an empty `on` changes nothing.
 */
export function changeNote(
  diagram: SequenceDiagram,
  elementId: string,
  changes: SequenceChanges<Note>,
): SequenceDiagram {
  const index = noteIndex(diagram, elementId);
  if (index === undefined) return diagram;
  const { on, ...rest } = changes;
  if (!isAnchor(diagram, changes.after)) return diagram;
  const before = diagram.notes!;
  const after = before.map((note, i) => {
    if (i !== index) return note;
    const result = changed(note, rest, ['after', 'text'], ['text']);
    const listed = relisted(diagram, note.on, on);
    return listed ? { ...result, on: listed } : result;
  });
  return same(before, after) ? diagram : { ...diagram, notes: after };
}

export function removeNote(diagram: SequenceDiagram, elementId: string): SequenceDiagram {
  const index = noteIndex(diagram, elementId);
  if (index === undefined) return diagram;
  return withNotes(
    diagram,
    diagram.notes!.filter((_, i) => i !== index),
  );
}

/**
 * The list of participants of a reference or note after a change: nothing when it stays as it is,
 * would be empty, or gains one the diagram does not have.
 */
function relisted(
  diagram: SequenceDiagram,
  before: readonly string[],
  given: readonly string[] | undefined,
): readonly string[] | undefined {
  const listed = [...new Set(given)];
  const fine =
    listed.length > 0 &&
    listed.every((end) => before.includes(end) || isParticipant(diagram, end)) &&
    !same(listed, before);
  return fine ? listed : undefined;
}

const MESSAGE_FIELDS = ['from', 'to', 'text', 'kind', 'activate'];
const MESSAGE_REQUIRED = ['from', 'to', 'kind'];

/**
 * The element with the changes of the named fields, in the form the reader gives it (parse.ts):
 * unset rather than empty or `false`. The element itself when that changes nothing.
 */
function changed<T extends object>(
  element: T,
  changes: object,
  fields: readonly string[],
  required: readonly string[],
): T {
  const result: Record<string, unknown> = { ...(element as Record<string, unknown>) };
  let differs = false;
  for (const [key, given] of Object.entries(changes)) {
    if (!fields.includes(key) || (required.includes(key) && !given)) continue;
    const value = given === '' || given === false ? undefined : (given as unknown);
    if (result[key] === value) continue;
    differs = true;
    if (value === undefined) delete result[key];
    else result[key] = value;
  }
  return differs ? (result as T) : element;
}

/** Whether two lists hold the same elements, by identity. */
const same = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a.length === b.length && a.every((item, i) => item === b[i]);

function insert<T>(list: readonly T[], item: T, index: number): T[] {
  const at = Math.max(0, Math.min(list.length, Math.trunc(index)));
  return [...list.slice(0, at), item, ...list.slice(at)];
}

/**
 * The lists of messages with `change` applied to each, the inner ones first; `owner` and `branch`
 * say which list it is, as it was before. What does not change stays the same object.
 */
export function rebuild(
  items: readonly SequenceItem[],
  change: (
    items: readonly SequenceItem[],
    owner: Fragment | undefined,
    branch: number,
  ) => readonly SequenceItem[],
  owner?: Fragment,
  branch = 0,
): readonly SequenceItem[] {
  const inner = items.map((item) => {
    if (!isFragment(item)) return item;
    const messages = rebuild(item.messages, change, item, 0);
    const before = item.else ?? [];
    const branches = before.map((b, i) => {
      const own = rebuild(b.messages, change, item, i + 1);
      return own === b.messages ? b : { ...b, messages: own };
    });
    if (messages === item.messages && same(before, branches)) return item;
    return { ...item, messages, ...(item.else ? { else: branches } : {}) };
  });
  // `change` finds entries by identity; where an inner list changed, the fragment is a copy.
  const result = change(same(items, inner) ? items : inner, owner, branch);
  return same(items, result) ? items : result;
}

/** The diagram with these groups; absent rather than empty. */
function withGroups(
  diagram: SequenceDiagram,
  groups: readonly ParticipantGroup[] | undefined,
): SequenceDiagram {
  const { groups: _, ...rest } = diagram;
  return groups && groups.length > 0 ? { ...rest, groups } : rest;
}

/** The diagram with these notes; absent rather than empty. */
export function withNotes(diagram: SequenceDiagram, notes: readonly Note[]): SequenceDiagram {
  const { notes: _, ...rest } = diagram;
  return notes.length > 0 ? { ...rest, notes } : rest;
}

/**
 * `after` with `notes`, where a note behind a message that was removed follows the last message
 * before it that stayed.
 */
function reanchored(
  before: SequenceDiagram,
  after: SequenceDiagram,
  notes: readonly Note[] | undefined,
): SequenceDiagram {
  if (!notes) return after;
  const left = new Set(allEntries(after.messages).map(({ id }) => id));
  const anchors = new Map<string, string | undefined>();
  let last: string | undefined;
  for (const { id } of allEntries(before.messages)) {
    if (left.has(id)) last = id;
    else anchors.set(id, last);
  }
  const moved = notes.map((note) => {
    if (note.after === undefined || !anchors.has(note.after)) return note;
    const anchor = anchors.get(note.after);
    return anchor === undefined ? { on: note.on, text: note.text } : { ...note, after: anchor };
  });
  return before.notes && same(before.notes, moved) ? after : withNotes(after, moved);
}

/** All messages and references in the order of the file. */
export function allEntries(
  items: readonly SequenceItem[],
  found: SequenceEntry[] = [],
): SequenceEntry[] {
  for (const item of items) {
    if (!isFragment(item)) {
      found.push(item);
      continue;
    }
    allEntries(item.messages, found);
    item.else?.forEach((branch) => allEntries(branch.messages, found));
  }
  return found;
}

/** The value of the diagram at the path of the element with this id. */
function valueOf(
  diagram: SequenceDiagram,
  elementId: string,
): { path: DocumentPath; value: unknown } | undefined {
  const element = sequenceElements(diagram).find((e) => e.elementId === elementId);
  if (!element) return undefined;
  const value = element.path.reduce<unknown>(
    (at, step) => (at as Record<string | number, unknown>)[step as string],
    diagram,
  );
  return { path: element.path, value };
}

/** The participants a message or reference names. */
export const participantsOf = (entry: SequenceEntry): readonly string[] =>
  isMessage(entry) ? [entry.from, entry.to] : entry.over;

/** The message, reference or fragment with this element id. */
function itemOf(diagram: SequenceDiagram, elementId: string): SequenceItem | undefined {
  const found = valueOf(diagram, elementId);
  return found && formatPath(found.path).startsWith('messages')
    ? (found.value as SequenceItem)
    : undefined;
}

function fragmentOf(diagram: SequenceDiagram, elementId: string): Fragment | undefined {
  const item = itemOf(diagram, elementId);
  return item && isFragment(item) ? item : undefined;
}

function noteIndex(diagram: SequenceDiagram, elementId: string): number | undefined {
  const path = valueOf(diagram, elementId)?.path;
  return path?.[0] === 'notes' ? (path[1] as number) : undefined;
}

/** The list a place names, if there is one. */
function targetOf(
  diagram: SequenceDiagram,
  { fragment, branch = 0 }: Place,
): { owner: Fragment | undefined; branch: number } | undefined {
  if (fragment === undefined) return branch === 0 ? { owner: undefined, branch } : undefined;
  const owner = fragmentOf(diagram, fragment);
  const exists = owner && Number.isInteger(branch) && branch >= 0;
  return exists && branch <= (owner.else?.length ?? 0) ? { owner, branch } : undefined;
}

function inserted(diagram: SequenceDiagram, item: SequenceItem, place: Place): SequenceDiagram {
  const target = targetOf(diagram, place);
  if (!target) return diagram;
  // `rebuild` names each list by the fragment as it was, so copies further in do not matter.
  const messages = rebuild(diagram.messages, (items, owner, branch) =>
    owner === target.owner && branch === target.branch
      ? insert(items, item, place.index ?? items.length)
      : items,
  );
  return { ...diagram, messages };
}

function updateFragment(
  diagram: SequenceDiagram,
  elementId: string,
  change: (fragment: Fragment) => Fragment,
): SequenceDiagram {
  const found = fragmentOf(diagram, elementId);
  if (!found) return diagram;
  const next = change(found);
  if (next === found) return diagram;
  const messages = rebuild(diagram.messages, (items) =>
    items.map((item) => (item === found ? next : item)),
  );
  return { ...diagram, messages };
}

const newFragment = (
  { fragment, label }: NewFragment,
  messages: readonly SequenceItem[],
): Fragment => (label ? { fragment, label, messages } : { fragment, messages });

const isParticipant = (diagram: SequenceDiagram, id: string): boolean =>
  diagram.participants.some((p) => p.id === id);

/** Whether a note may follow this; nothing, also as empty text, is fine. */
const isAnchor = (diagram: SequenceDiagram, id: string | undefined): boolean =>
  !id || allEntries(diagram.messages).some((entry) => entry.id === id);

/**
 * The ids of all participants, groups and messages, and of the entries of `annotations`. Ids that are only referred to are taken too, so that a
 * new element does not silently repair a dangling reference.
 */
export function takenIds(diagram: SequenceDiagram): Set<string> {
  return new Set(
    [
      ...diagram.participants.map(({ id }) => id),
      ...(diagram.groups ?? []).flatMap(({ id, participants }) => [id, ...participants]),
      ...allEntries(diagram.messages).flatMap((entry) => [entry.id, ...participantsOf(entry)]),
      ...(diagram.notes ?? []).flatMap(({ on, after }) => [...on, after]),
      ...annotationIds(diagram),
    ].filter((id) => id !== undefined),
  );
}

/** The first id with this prefix that is not taken. */
export function freeId(taken: ReadonlySet<string>, prefix: string): string {
  let n = 1;
  while (taken.has(`${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
}

const newId = (diagram: SequenceDiagram, prefix: string): string =>
  freeId(takenIds(diagram), prefix);
