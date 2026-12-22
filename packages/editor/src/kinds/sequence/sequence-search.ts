import { isFragment, type SequenceDiagram, type SequenceItem } from '@gravionlabs/cartouche-uml';
import type { SearchableElement } from '../../documents/editor-kind';
import { fragmentsOf, notesOf } from './edits';

/**
 * Participants by name, then messages and fragments from the top down, a fragment by the conditions
 * of its branches, and then the notes. A message of an unknown participant is not drawn, so it is not
 * found either.
 */
export function searchableSequenceElements(diagram: SequenceDiagram): readonly SearchableElement[] {
  const participants = new Set(diagram.participants.map(({ id }) => id));
  const frames = new Map(
    fragmentsOf(diagram).map(({ fragment, elementId }) => [fragment, elementId]),
  );
  const walk = (items: readonly SequenceItem[]): SearchableElement[] =>
    items.flatMap((item) => {
      if (!isFragment(item)) {
        const { id, from, to, text } = item;
        return text && participants.has(from) && participants.has(to)
          ? [{ id, texts: [text] }]
          : [];
      }
      const branches = [item, ...(item.else ?? [])];
      return [
        { id: frames.get(item)!, texts: branches.flatMap(({ label }) => label ?? []) },
        ...branches.flatMap(({ messages }) => walk(messages)),
      ];
    });
  return [
    ...diagram.participants.map(({ id, name }) => ({ id, texts: [name] })),
    ...walk(diagram.messages),
    ...notesOf(diagram).flatMap(({ note, elementId }) =>
      participants.has(note.on) ? [{ id: elementId, texts: [note.text] }] : [],
    ),
  ];
}
