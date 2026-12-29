// The numbers of the messages of a sequence diagram with `numbered: true`. They are never in the file.

import { type Branch, isFragment, isRef, type SequenceDiagram, type SequenceItem } from './model';

/**
 * The number of each message by its id, from 1 in their order, also inside fragments. A reference has
 * none, and a diagram without `numbered` has no numbers. A message in `ghosts`, which a comparison
 * only draws to show it as removed, is not counted.
 */
export function messageNumbers(
  diagram: SequenceDiagram,
  ghosts: ReadonlySet<SequenceItem | Branch['messages']> = new Set(),
): ReadonlyMap<string, number> {
  const numbers = new Map<string, number>();
  const walk = (items: readonly SequenceItem[]) => {
    for (const item of items) {
      if (isFragment(item)) {
        walk(item.messages);
        item.else?.forEach((branch) => walk(branch.messages));
      } else if (!isRef(item) && !ghosts.has(item)) {
        numbers.set(item.id, numbers.size + 1);
      }
    }
  };
  if (diagram.numbered) walk(diagram.messages);
  return numbers;
}

/** The text of a message as it is shown: its number, if it has one, at its start. */
export function numberedText(text: string, number: number | undefined): string {
  if (number === undefined) return text;
  return text ? `${number}. ${text}` : `${number}.`;
}
