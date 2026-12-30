// Finds the elements of a sequence diagram again in a newer model of its document. Participants,
// messages, and the notes and frames of `annotations` have ids. Fragments and own notes are named by their place (`elements.ts`), so they are told
// by what they hold. Rather none than another one: what is not certain is left out.

import { sequenceElements } from './elements';
import { type Fragment, messageIds, type Note, type SequenceDiagram } from './model';

/** The {@link DiagramKind.carry} of sequence diagrams. */
export function carrySequenceElements(
  from: SequenceDiagram,
  to: SequenceDiagram,
  ids: readonly string[],
): readonly string[] {
  const before = elementsOf(from);
  const after = elementsOf(to);
  const stayed = new Set(messageIds(from.messages));
  const shared = new Set(messageIds(to.messages).filter((id) => stayed.has(id)));

  const found = new Map([
    ...match(before.notes, after.notes, [
      ({ on, text }) => JSON.stringify([on, text]),
      ({ on, after }) => JSON.stringify([on, after]),
      ({ after, text }) => JSON.stringify([after, text]),
    ]),
    ...match(before.fragments, after.fragments, [
      // The messages it holds that both models have; an empty one is told by its content alone.
      ({ fragment, messages, else: branches = [] }) => {
        const held = [{ messages }, ...branches]
          .flatMap((branch) => messageIds(branch.messages))
          .filter((id) => shared.has(id));
        return held.length > 0 ? JSON.stringify([fragment, held.sort()]) : undefined;
      },
    ]),
  ]);

  return ids.flatMap((id) => {
    if (before.named.has(id)) return after.named.has(id) ? [id] : [];
    const now = found.get(id);
    return now === undefined ? [] : [now];
  });
}

interface Unnamed<T> {
  readonly elementId: string;
  readonly value: T;
}

function elementsOf(diagram: SequenceDiagram) {
  const named = new Set((diagram.annotations ?? []).map(({ id }) => id));
  const fragments: Unnamed<Fragment>[] = [];
  const notes: Unnamed<Note>[] = [];
  for (const { elementId, path } of sequenceElements(diagram)) {
    const value = path.reduce<unknown>(
      (at, step) => (at as Record<string | number, unknown>)[step],
      diagram,
    ) as object;
    if ('id' in value) named.add(elementId);
    else if (path[0] === 'notes') notes.push({ elementId, value: value as Note });
    else fragments.push({ elementId, value: value as Fragment });
  }
  return { named, fragments, notes };
}

/**
 * The new element id of each old one that is found again. First the elements with the same content,
 * those alike in their order, as long as there are as many as before. Then changed ones by the
 * `traits`: a trait counts when one element alone has it, before and after, and all that count have
 * to point to the same element, which no other old one points to.
 */
function match<T>(
  before: readonly Unnamed<T>[],
  after: readonly Unnamed<T>[],
  traits: readonly ((value: T) => string | undefined)[],
): Map<string, string> {
  const found = new Map<string, string>();
  const newByContent = byContent(after);
  for (const [key, olds] of byContent(before)) {
    const news = newByContent.get(key);
    if (news?.length !== olds.length) continue;
    olds.forEach(({ elementId }, i) => found.set(elementId, news[i]!.elementId));
  }

  const taken = new Set(found.values());
  const claims = new Map<string, string[]>();
  for (const old of before) {
    if (found.has(old.elementId)) continue;
    const candidates = new Set<string>();
    for (const trait of traits) {
      const key = trait(old.value);
      if (key === undefined) continue;
      const olds = before.filter(({ value }) => trait(value) === key);
      const news = after.filter(({ value }) => trait(value) === key);
      if (olds.length === 1 && news.length === 1) candidates.add(news[0]!.elementId);
    }
    const [candidate, ...others] = candidates;
    if (candidate === undefined || others.length > 0 || taken.has(candidate)) continue;
    claims.set(candidate, [...(claims.get(candidate) ?? []), old.elementId]);
  }
  for (const [now, [old, ...others]] of claims) {
    if (others.length === 0) found.set(old!, now);
  }
  return found;
}

function byContent<T>(elements: readonly Unnamed<T>[]): Map<string, Unnamed<T>[]> {
  const groups = new Map<string, Unnamed<T>[]>();
  for (const element of elements) {
    const key = content(element.value);
    groups.set(key, [...(groups.get(key) ?? []), element]);
  }
  return groups;
}

/** Equal for equal values, whatever the order of their fields. */
function content(value: unknown): string {
  return JSON.stringify(value, (_, held: unknown) =>
    held && typeof held === 'object' && !Array.isArray(held)
      ? Object.fromEntries(Object.entries(held).sort(([a], [b]) => (a < b ? -1 : 1)))
      : held,
  );
}
