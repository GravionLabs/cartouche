// Two states of a sequence diagram in one drawing. What was removed is put back into the new diagram,
// where it stood; it has its place but no effect on activations and lifelines.

import { annotationIds, type SvgOptions } from '@gravionlabs/cartouche-format';
import {
  changeSummary,
  type Mark,
  content,
  merge,
  mergeAnnotations,
  pair,
} from '@gravionlabs/cartouche-drawing';
import {
  diffSequenceDiagrams,
  matchBranches,
  matchEntries,
  matchFragments,
  matchGroups,
  matchNotes,
  type Placed,
  placed,
} from './diff';
import {
  type Branch,
  type Fragment,
  isFragment,
  isRef,
  messageIds,
  type Note,
  type Participant,
  type ParticipantGroup,
  type SequenceDiagram,
  type SequenceItem,
} from './model';
import { drawSequenceDiagram, renderSequenceDiagramSvg } from './svg';

/** The {@link DiagramKind.diffSvg} of sequence diagrams. */
export function renderSequenceDiagramDiffSvg(
  from: SequenceDiagram,
  to: SequenceDiagram,
  options: SvgOptions = {},
): string {
  const diff = diffSequenceDiagrams(from, to);
  if (diff.changes.length === 0) return renderSequenceDiagramSvg(to, options);
  const { diagram, marks, ghosts } = together(from, to, diff.changes);
  return drawSequenceDiagram(diagram, options, {
    marks,
    ghosts,
    now: to,
    summary: changeSummary(diff),
  });
}

/** The new diagram with what was removed, and the mark of everything in it that has one. */
function together(
  from: SequenceDiagram,
  to: SequenceDiagram,
  changes: ReturnType<typeof diffSequenceDiagrams>['changes'],
) {
  const marks = new Map<object, Mark>();
  const ghosts = new Set<SequenceItem | Branch['messages']>();
  const changedIds = (element: string) =>
    new Set(
      changes.filter((c) => c.change === 'changed' && c.element === element).map(({ id }) => id!),
    );

  // An id of something removed may name something else in the new diagram, or be named by a note or
  // frame there: what is put back must not give that a meaning.
  const taken = new Set([
    ...[...to.participants, ...(to.groups ?? [])].map(({ id }) => id),
    ...messageIds(to.messages),
    ...annotationIds(to),
  ]);
  const free = (id: string) => {
    let next = id;
    while (taken.has(next)) next += '~';
    taken.add(next);
    return next;
  };

  const people = pair(from.participants, to.participants, ({ id }) => id);
  const removedPeople = new Map(people.removed.map((p) => [p.id, free(p.id)]));
  const person = (id: string) => removedPeople.get(id) ?? id;
  const changedPeople = changedIds('participant');
  const stayingPeople = new Map(
    to.participants.map((p) => {
      const next: Participant = { ...p };
      if (people.added.includes(p)) marks.set(next, 'added');
      else if (changedPeople.has(p.id)) marks.set(next, 'changed');
      return [p.id, next] as const;
    }),
  );
  const participants = merge(
    [...stayingPeople.values()],
    from.participants,
    (p) => (removedPeople.has(p.id) ? undefined : stayingPeople.get(p.id)),
    (p) => {
      if (!removedPeople.has(p.id)) return undefined;
      const ghost: Participant = { ...p, id: person(p.id) };
      marks.set(ghost, 'removed');
      return ghost;
    },
  );

  const removedGroups = new Map<string, string>();
  const grouped = matchGroups(from, to);
  const changedGroups = changedIds('group');
  const groups = [
    ...(to.groups ?? []).map((group) => {
      const next: ParticipantGroup = { ...group };
      if (grouped.added.includes(group)) marks.set(next, 'added');
      else if (changedGroups.has(group.id)) marks.set(next, 'changed');
      return next;
    }),
    ...grouped.removed.map((group) => {
      removedGroups.set(group.id, free(group.id));
      const ghost: ParticipantGroup = {
        ...group,
        id: removedGroups.get(group.id)!,
        participants: group.participants.map(person),
      };
      marks.set(ghost, 'removed');
      return ghost;
    }),
  ];

  // Messages and fragments: which old one each new one is.
  const before = placed(from);
  const after = placed(to);
  const messages = matchEntries(before, after);
  const fragments = matchFragments(before, after);
  const kept = [...messages.kept, ...fragments.kept];
  /** The new item of each old one that both have, and the other way round. */
  const is = new Map(kept.map(([old, now]) => [old.item, now.item]));
  const was = new Map(kept.map(([old, now]) => [now.item, old.item]));
  const places = new Map<SequenceItem, Placed>(after.map((value) => [value.item, value]));
  const changed = new Set(
    ['message', 'reference', 'fragment'].flatMap((element) => [...changedIds(element)]),
  );
  const removedMessages = new Map<string, string>();
  /** The drawn item of each new one. */
  const drawn = new Map<SequenceItem, SequenceItem>();

  const ghost = (item: SequenceItem): SequenceItem | undefined => {
    if (is.has(item)) return undefined;
    let back: SequenceItem;
    if (isFragment(item)) {
      const inner = (list: readonly SequenceItem[]) => list.flatMap((i) => ghost(i) ?? []);
      back = {
        ...item,
        messages: inner(item.messages),
        ...(item.else && {
          else: item.else.map((branch) => ({ ...branch, messages: inner(branch.messages) })),
        }),
      };
    } else {
      const id = free(item.id);
      removedMessages.set(item.id, id);
      back = isRef(item)
        ? { ...item, id, over: item.over.map(person) }
        : { ...item, id, from: person(item.from), to: person(item.to) };
    }
    marks.set(back, 'removed');
    ghosts.add(back);
    return back;
  };

  /** A list of the new diagram with what was removed from the old list that it is. */
  const items = (now: readonly SequenceItem[], old: readonly SequenceItem[]): SequenceItem[] => {
    const next = now.map((item) => {
      const value = isFragment(item) ? fragment(item) : { ...item };
      const mark = !was.has(item)
        ? 'added'
        : changed.has(places.get(item)!.id)
          ? 'changed'
          : undefined;
      if (mark) marks.set(value, mark);
      drawn.set(item, value);
      return value;
    });
    return merge(next, old, (item) => drawn.get(is.get(item)!), ghost);
  };

  const fragment = (now: Fragment): Fragment => {
    const old = was.get(now) as Fragment | undefined;
    const oldBranches = old ? [old, ...(old.else ?? [])] : [];
    /** The new branch of each old one that is still there. */
    const matched = old ? matchBranches(old, now) : new Map<number, number>();
    const kept = new Set(matched.values());
    const oldItems = (branch: number): readonly SequenceItem[] =>
      [...matched].flatMap(([a, b]) => (b === branch ? oldBranches[a]!.messages : []));
    const { label, messages, else: others = [], ...rest } = now;
    // A branch is marked and a ghost by its list of messages, which the first one has too.
    const branches = [{ ...(label !== undefined && { label }), messages }, ...others].map(
      (branch, i): Branch => {
        const next = { ...branch, messages: items(branch.messages, oldItems(i)) };
        if (old && !kept.has(i)) marks.set(next.messages, 'added');
        return next;
      },
    );
    // A branch that is gone follows the one it followed; the first one stays first.
    const [first, ...further] = merge(
      branches,
      oldBranches.map((_, i) => i),
      (i) => (matched.has(i) ? branches[matched.get(i)!] : undefined),
      (i) => {
        if (matched.has(i)) return undefined;
        const { label, messages } = oldBranches[i]!;
        const gone: Branch = {
          ...(label !== undefined && { label }),
          messages: messages.flatMap((item) => ghost(item) ?? []),
        };
        marks.set(gone.messages, 'removed');
        ghosts.add(gone.messages);
        return gone;
      },
    );
    return { ...rest, ...first!, ...(further.length > 0 && { else: further }) };
  };

  const list = items(to.messages, from.messages);
  // After the messages, so that the removed ones have their new ids.
  const oldIds = new Set([
    ...[...from.participants, ...(from.groups ?? [])].map(({ id }) => id),
    ...messageIds(from.messages),
  ]);
  const merged = mergeAnnotations(from.annotations ?? [], to.annotations ?? [], {
    idOf: free,
    targetOf: (id) =>
      oldIds.has(id)
        ? (removedPeople.get(id) ?? removedGroups.get(id) ?? removedMessages.get(id) ?? id)
        : undefined,
  });
  for (const [annotation, mark] of merged.marks) marks.set(annotation, mark);
  const diagram: SequenceDiagram = {
    ...to,
    ...(merged.annotations.length > 0 && { annotations: merged.annotations }),
    participants,
    ...(groups.length > 0 && { groups }),
    messages: list,
    ...notes(from, to, marks, person, (id) => removedMessages.get(id) ?? id),
  };
  return { diagram, marks, ghosts };
}

function notes(
  from: SequenceDiagram,
  to: SequenceDiagram,
  marks: Map<object, Mark>,
  person: (id: string) => string,
  message: (id: string) => string,
): { notes?: readonly Note[] } {
  const { removed, added, kept } = matchNotes(from, to);
  const old = new Map(kept.map(([a, b]) => [b, a]));
  const now = (to.notes ?? []).map((note) => {
    const next = { ...note };
    const before = old.get(note);
    if (added.includes(note)) marks.set(next, 'added');
    else if (before && content(before) !== content(note)) marks.set(next, 'changed');
    return next;
  });
  const gone = removed.map((note) => {
    const next: Note = {
      ...note,
      on: note.on.map(person),
      ...(note.after !== undefined && { after: message(note.after) }),
    };
    marks.set(next, 'removed');
    return next;
  });
  const all = [...now, ...gone];
  return all.length > 0 ? { notes: all } : {};
}
