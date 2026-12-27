// What differs between two sequence diagrams. Participants and messages are matched by their id.
// Fragments and notes have none: they are matched by what they hold. The order of participants,
// messages and fragments is part of the diagram.

import type { DiagramDiff, ElementChange, FieldChange } from '@gravionlabs/cartouche-format';
import { changed, content, fieldChanges, pair, type Pairs } from '@gravionlabs/cartouche-drawing';
import { sequenceElements } from './elements';
import {
  type Fragment,
  isFragment,
  isMessage,
  isRef,
  messageIds,
  type Note,
  type SequenceDiagram,
  type SequenceItem,
} from './model';

/** The {@link DiagramKind.diff} of sequence diagrams, which have no positions. */
export function diffSequenceDiagrams(from: SequenceDiagram, to: SequenceDiagram): DiagramDiff {
  const header = ({ name, description }: SequenceDiagram) => ({ name, description });
  return {
    changes: [
      ...changed('diagram', to.name, undefined, fieldChanges(header(from), header(to))),
      ...participants(from, to),
      ...items(from, to),
      ...notes(from, to),
    ],
    positionsChanged: 0,
  };
}

function participants(from: SequenceDiagram, to: SequenceDiagram): ElementChange[] {
  const { removed, added, kept } = pair(from.participants, to.participants, ({ id }) => id);
  const order = reordered(
    kept.map(([old, now]) => [from.participants.indexOf(old), to.participants.indexOf(now)]),
    kept.map(([, now]) => now.name),
  );
  return [
    ...removed.map(({ id, name }) => entry('removed', 'participant', name, id)),
    ...added.map(({ id, name }) => entry('added', 'participant', name, id)),
    ...kept.flatMap(([old, now], i) =>
      changed('participant', now.name, now.id, [
        ...fieldChanges({ name: old.name, kind: old.kind }, { name: now.name, kind: now.kind }),
        ...(order.get(i) ?? []),
      ]),
    ),
  ];
}

/** A message or fragment with its place in the tree of messages. */
export interface Placed {
  readonly id: string;
  readonly item: SequenceItem;
  /** The fragment that holds it; none at the top. */
  readonly parent?: Placed;
  /** The branch of the parent, 0 for its first. */
  readonly branch: number;
  /** Its index in that list. */
  readonly index: number;
}

export function placed(diagram: SequenceDiagram): Placed[] {
  const ids = new Map(
    sequenceElements(diagram).map(({ elementId, path }) => [content(path), elementId]),
  );
  const found: Placed[] = [];
  const walk = (
    list: readonly SequenceItem[],
    path: (string | number)[],
    branch: number,
    parent?: Placed,
  ) => {
    list.forEach((item, index) => {
      const at = [...path, index];
      const here: Placed = { id: ids.get(content(at))!, item, parent, branch, index };
      found.push(here);
      if (!isFragment(item)) return;
      walk(item.messages, [...at, 'messages'], 0, here);
      item.else?.forEach((other, j) =>
        walk(other.messages, [...at, 'else', j, 'messages'], j + 1, here),
      );
    });
  };
  walk(diagram.messages, ['messages'], 0);
  return found;
}

function items(from: SequenceDiagram, to: SequenceDiagram): ElementChange[] {
  const before = placed(from);
  const after = placed(to);
  const messages = matchEntries(before, after);
  const fragments = matchFragments(before, after);
  const kept = [...messages.kept, ...fragments.kept];
  /** The new element of each old one that both have. */
  const now = new Map(kept);
  /** For each kept fragment, the new branch of each old one that it still has. */
  const branches = new Map(
    fragments.kept.map(([old, next]) => [old, matchBranches(old.item, next.item)]),
  );
  const reorderedBranches = new Map(
    fragments.kept.map(([old, next]) => [next, branchOrder(branches.get(old)!)]),
  );

  /** The list an element of the new model stands in. */
  const list = ({ parent, branch }: Placed) => `${parent?.id ?? ''} ${branch}`;
  const stayed = kept.filter(([old, next]) => {
    const parent = old.parent && now.get(old.parent);
    return old.parent
      ? parent !== undefined &&
          parent === next.parent &&
          branches.get(old.parent)!.get(old.branch) === next.branch
      : next.parent === undefined;
  });
  const order = new Map<Placed, readonly FieldChange[]>();
  for (const key of new Set(stayed.map(([, next]) => list(next)))) {
    const siblings = stayed
      .filter(([, next]) => list(next) === key)
      .sort(([a], [b]) => a.index - b.index);
    for (const [i, change] of reordered(
      siblings.map(([a, b]) => [a.index, b.index]),
      siblings.map(([, b]) => itemName(b.item)),
    )) {
      order.set(siblings[i]![1], change);
    }
  }
  const inPlace = new Set(stayed.map(([, next]) => next));

  const compare = ([old, next]: readonly [Placed, Placed]): ElementChange[] =>
    changed(elementOf(next.item), itemName(next.item), next.id, [
      ...fieldChanges(itemFields(old.item), itemFields(next.item)),
      ...(reorderedBranches.get(next) ?? []),
      ...(inPlace.has(next)
        ? (order.get(next) ?? [])
        : [moved(old, next, old.parent !== undefined && now.get(old.parent) === next.parent)]),
    ]);
  const whole = (change: 'added' | 'removed', { item, id }: Placed) =>
    entry(change, elementOf(item), itemName(item), id);

  return [
    ...[...messages.removed, ...fragments.removed].map((value) => whole('removed', value)),
    ...[...messages.added, ...fragments.added].map((value) => whole('added', value)),
    ...kept.sort(([, a], [, b]) => after.indexOf(a) - after.indexOf(b)).flatMap(compare),
  ];
}

/**
 * Pairs the messages by id, and the references by id: a message that became a reference, or the
 * other way round, is removed and added.
 */
export function matchEntries(before: readonly Placed[], after: readonly Placed[]): Pairs<Placed> {
  const messages = pair(
    before.filter(({ item }) => isMessage(item)),
    after.filter(({ item }) => isMessage(item)),
    ({ id }) => id,
  );
  const refs = pair(
    before.filter(({ item }) => isRef(item)),
    after.filter(({ item }) => isRef(item)),
    ({ id }) => id,
  );
  return {
    removed: [...messages.removed, ...refs.removed],
    added: [...messages.added, ...refs.added],
    kept: [...messages.kept, ...refs.kept],
  };
}

/** What a change of an item calls it. */
const elementOf = (item: SequenceItem): string =>
  isFragment(item) ? 'fragment' : isRef(item) ? 'reference' : 'message';

/** The branches of a fragment, the first included, each with its label and the ids it holds. */
export function branchesOf(item: SequenceItem) {
  const { label, messages, else: others = [] } = item as Fragment;
  return [{ label, messages }, ...others].map((branch) => ({
    label: branch.label,
    ids: new Set(messageIds(branch.messages)),
  }));
}

/** The share of the ids of both sets that is in both. */
function shared(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  const common = [...a].filter((id) => b.has(id)).length;
  return common === 0 ? 0 : common / (a.size + b.size - common);
}

/** Takes the pairs with the highest scores first, each old and each new value only once. */
function best<T>(scored: { old: T; now: T; score: number[] }[]): Map<T, T> {
  scored.sort((a, b) => {
    const i = a.score.findIndex((value, at) => value !== b.score[at]);
    return i < 0 ? 0 : b.score[i]! - a.score[i]!;
  });
  const found = new Map<T, T>();
  const taken = new Set<T>();
  for (const { old, now } of scored) {
    if (found.has(old) || taken.has(now)) continue;
    found.set(old, now);
    taken.add(now);
  }
  return found;
}

/**
 * Pairs the branches of a kept fragment, by their number: by the messages they hold, then by label.
 * Without such a message, the label has to be the same.
 */
export function matchBranches(from: SequenceItem, to: SequenceItem): Map<number, number> {
  const news = branchesOf(to);
  return best(
    branchesOf(from).flatMap((a, old) =>
      news.flatMap((b, now) => {
        const share = shared(a.ids, b.ids);
        const sameLabel = a.label === b.label;
        if (share === 0 && !sameLabel) return [];
        return [{ old, now, score: [share, Number(sameLabel), -Math.abs(old - now)] }];
      }),
    ),
  );
}

/**
 * The `branches` field of a fragment whose kept branches changed their order: their old numbers,
 * from 1, in the old and in the new order. The labels alone need not show it.
 */
function branchOrder(matched: ReadonlyMap<number, number>): FieldChange[] {
  const old = [...matched.keys()].sort((a, b) => a - b);
  const now = [...old].sort((a, b) => matched.get(a)! - matched.get(b)!);
  const numbers = (branches: number[]) => branches.map((branch) => branch + 1);
  return content(old) === content(now)
    ? []
    : [{ field: 'branches', old: numbers(old), new: numbers(now) }];
}

/**
 * Pairs the fragments, the most alike first: by the share of the messages of both models they hold,
 * then by kind and label. Without such a message, kind and label have to be the same.
 */
export function matchFragments(before: readonly Placed[], after: readonly Placed[]) {
  const olds = before.filter(({ item }) => isFragment(item));
  const news = after.filter(({ item }) => isFragment(item));
  const held = ({ item }: Placed) => new Set(branchesOf(item).flatMap(({ ids }) => [...ids]));
  const found = best(
    olds.flatMap((old) =>
      news.flatMap((now) => {
        const a = old.item as Fragment;
        const b = now.item as Fragment;
        const share = shared(held(old), held(now));
        const sameKind = a.fragment === b.fragment;
        const sameLabel = a.label === b.label;
        if (share === 0 && !(sameKind && sameLabel)) return [];
        const alike = Number(content(a) === content(b));
        return [{ old, now, score: [share, alike, Number(sameKind), Number(sameLabel)] }];
      }),
    ),
  );
  const taken = new Set(found.values());
  return {
    kept: [...found],
    removed: olds.filter((value) => !found.has(value)),
    added: news.filter((value) => !taken.has(value)),
  };
}

/** The notes of both, which have no ids: by what they say and where they stand. */
export function matchNotes(from: SequenceDiagram, to: SequenceDiagram): Pairs<Note> {
  // The same notes first, then those in the same place, then those with the same text.
  const same = pair(from.notes ?? [], to.notes ?? [], content);
  const placedAlike = pair(same.removed, same.added, ({ on, after }) => content([on, after ?? '']));
  const worded = pair(placedAlike.removed, placedAlike.added, ({ on, text }) =>
    content([on, text]),
  );
  return {
    removed: worded.removed,
    added: worded.added,
    kept: [...same.kept, ...placedAlike.kept, ...worded.kept],
  };
}

function notes(from: SequenceDiagram, to: SequenceDiagram): ElementChange[] {
  const ids = (diagram: SequenceDiagram) => {
    const named = new Map(
      sequenceElements(diagram).map(({ elementId, path }) => [content(path), elementId]),
    );
    return (note: Note) => named.get(content(['notes', diagram.notes!.indexOf(note)]))!;
  };
  const oldId = ids(from);
  const newId = ids(to);
  const { removed, added, kept } = matchNotes(from, to);
  return [
    ...removed.map((note) => entry('removed', 'note', note.text, oldId(note))),
    ...added.map((note) => entry('added', 'note', note.text, newId(note))),
    ...kept.flatMap(([old, now]) =>
      changed(
        'note',
        now.text,
        newId(now),
        fieldChanges(
          { on: old.on, after: old.after, text: old.text },
          { on: now.on, after: now.after, text: now.text },
        ),
      ),
    ),
  ];
}

/**
 * The `order` field of the fewest entries that have to move to get from the old order to the new
 * one, by their index in `indexes`: pairs of old and new index. It names the entry that stayed which
 * the moved one follows, in the old and in the new order. Places would not do: added and removed
 * siblings shift them too, so a moved entry can have the same one twice.
 */
export function reordered(
  indexes: readonly (readonly number[])[],
  names: readonly string[],
): Map<number, FieldChange[]> {
  const byOld = indexes.map((_, i) => i).sort((a, b) => indexes[a]![0]! - indexes[b]![0]!);
  // The longest run that keeps its order stays; the others moved.
  const runs: number[][] = [];
  byOld.forEach((i, at) => {
    let best: number[] = [];
    for (let j = 0; j < at; j++) {
      const run = runs[j]!;
      if (indexes[byOld[j]!]![1]! < indexes[i]![1]! && run.length > best.length) best = run;
    }
    runs.push([...best, i]);
  });
  const stay = new Set(runs.reduce((a, b) => (b.length > a.length ? b : a), []));
  /** The last entry that stayed before this one, in the old (0) or the new (1) order. */
  const follows = (i: number, side: 0 | 1) =>
    [...stay]
      .filter((other) => indexes[other]![side]! < indexes[i]![side]!)
      .sort((a, b) => indexes[b]![side]! - indexes[a]![side]!)[0];
  const words = (i: number | undefined) => (i === undefined ? 'first' : `after ${names[i]!}`);
  return new Map(
    byOld
      .filter((i) => !stay.has(i))
      .map((i) => {
        // Never the same entry: else the moved one could have stayed between the same two.
        const old = words(follows(i, 0));
        const next = follows(i, 1);
        // Another entry with the same name.
        const now = words(next) === old ? `after another ${names[next!]!}` : words(next);
        return [i, [{ field: 'order', old, new: now }]];
      }),
  );
}

const entry = (
  change: 'added' | 'removed',
  element: string,
  name: string,
  id: string,
): ElementChange => ({ change, element, name, id });

function itemName(item: SequenceItem): string {
  if (isFragment(item)) return `${item.fragment}${item.label ? ` ${item.label}` : ''}`;
  if (isRef(item)) return item.ref;
  return item.text ?? `${item.from} → ${item.to}`;
}

/** Where an element stands: the fragment that holds it, with the branch; `null` at the top. */
function within({ parent, branch }: Placed): string | null {
  if (!parent) return null;
  const name = itemName(parent.item);
  if (branch === 0) return name;
  const label = (parent.item as Fragment).else?.[branch - 1]?.label;
  return `${name}, else ${label ?? branch}`;
}

/**
 * The `within` field of an element that moved. Where both places have the same words, the new one
 * says that it is another: branch of the same fragment, or fragment.
 */
function moved(old: Placed, next: Placed, sameFragment: boolean): FieldChange {
  const before = within(old);
  let after = within(next);
  if (before === after) after = sameFragment ? `${after} (another branch)` : `another ${after}`;
  return { field: 'within', old: before, new: after };
}

function itemFields(item: SequenceItem): Record<string, unknown> {
  if (isFragment(item)) {
    return {
      fragment: item.fragment,
      label: item.label,
      else: item.else?.map((branch) => branch.label ?? ''),
    };
  }
  if (isRef(item)) {
    const { ref, over, file } = item;
    return { ref, over, file };
  }
  const { from, to, text, kind, activate = false } = item;
  return { from, to, text, kind, activate };
}
