// The elements of a sequence diagram with their element ids (ADR 0003) and their places in the file.

import { type DocumentPath, formatPath } from '@gravionlabs/cartouche-format';
import { type SequenceDiagram, type SequenceItem, isFragment } from './model';

export interface SequenceElement {
  readonly elementId: string;
  readonly path: DocumentPath;
}

/**
 * Participants, their groups and messages are named by their id. Fragments and notes have none: each is named `@`
 * and its path, e.g. `@messages[2]` or `@notes[0]`, with a further `@` in front for as long as that
 * is the id of a participant, group, message or entry of `annotations`.
 */
export function sequenceElements(diagram: SequenceDiagram): readonly SequenceElement[] {
  // Notes and frames are no elements here, but their ids are taken.
  const ids = new Set(
    [...diagram.participants, ...(diagram.annotations ?? [])].map(({ id }) => id),
  );
  const found: { id?: string; path: DocumentPath }[] = diagram.participants.map(({ id }, i) => ({
    id,
    path: ['participants', i],
  }));

  diagram.groups?.forEach(({ id }, i) => {
    ids.add(id);
    found.push({ id, path: ['groups', i] });
  });

  const walk = (items: readonly SequenceItem[], at: DocumentPath): void => {
    items.forEach((item, i) => {
      const path = [...at, i];
      if (!isFragment(item)) {
        ids.add(item.id);
        found.push({ id: item.id, path });
        return;
      }
      found.push({ path });
      walk(item.messages, [...path, 'messages']);
      item.else?.forEach((branch, j) => walk(branch.messages, [...path, 'else', j, 'messages']));
    });
  };
  walk(diagram.messages, ['messages']);
  diagram.notes?.forEach((_, i) => found.push({ path: ['notes', i] }));

  return found.map(({ id, path }) => {
    if (id !== undefined) return { elementId: id, path };
    let elementId = `@${formatPath(path)}`;
    while (ids.has(elementId)) elementId = `@${elementId}`;
    return { elementId, path };
  });
}

/** The value at the path of an element. */
export const elementValue = (diagram: SequenceDiagram, path: DocumentPath): unknown =>
  path.reduce<unknown>((value, step) => (value as Record<string | number, unknown>)[step], diagram);
