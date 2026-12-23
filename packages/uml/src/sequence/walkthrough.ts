// The way of a reader through a sequence diagram, message by message.
// Follows the idea of packages/core/src/walkthrough.ts of GravionLabs/ariadne at 58d8016.
import { formatPath, type DocumentPath } from '@gravionlabs/cartouche-format';
import { sequenceElements } from './elements';
import {
  type FragmentKind,
  isFragment,
  isMessage,
  type SequenceDiagram,
  type SequenceEntry,
  type SequenceItem,
} from './model';

/** The fragment, and the branch of it, a message or reference is in. */
export interface WalkContext {
  readonly fragment: FragmentKind;
  /** The condition of the branch. */
  readonly label?: string;
}

export interface WalkStep {
  /** A message or a reference. */
  readonly entry: SequenceEntry;
  /** The fragments around it, the outermost first. */
  readonly fragments: readonly WalkContext[];
}

/**
 * An `alt` with several branches, of which the reader has to choose one to go on, or a `critical`
 * with options, of which the reader takes one or none.
 */
export interface WalkChoice {
  readonly fragment: 'alt' | 'critical';
  /** The element id of the fragment. */
  readonly elementId: string;
  /**
   * The conditions of its branches, in their order. The first branch of a `critical` has been gone
   * through already: to choose it is to go on without an option.
   */
  readonly branches: readonly (string | undefined)[];
}

export interface Walk {
  readonly steps: readonly WalkStep[];
  /** What follows the last step; absent when the walk reaches the end of the diagram. */
  readonly choice?: WalkChoice;
}

/**
 * The messages and references in the order a reader goes through them. Every fragment is entered where it stands,
 * with all its branches, and a `loop` runs once. Only of an `alt` with several branches one is
 * taken: the one `choices` names by the element id of the fragment. Without it the walk stops
 * there. The first branch of a `critical` is always gone through; if it has options, `choices`
 * names one of them in the same way, or 0 for none. What is not drawn, such as a message to an unknown participant, is left out.
 */
export function walkSequenceDiagram(
  diagram: SequenceDiagram,
  choices: ReadonlyMap<string, number> = new Map(),
): Walk {
  const participants = new Set(diagram.participants.map(({ id }) => id));
  const names = new Map(
    sequenceElements(diagram).map(({ elementId, path }) => [formatPath(path), elementId]),
  );
  const steps: WalkStep[] = [];
  let choice: WalkChoice | undefined;

  /** Returns `false` when the walk stops at a choice. */
  const walk = (
    items: readonly SequenceItem[],
    at: DocumentPath,
    fragments: readonly WalkContext[],
  ): boolean =>
    items.every((item, i) => {
      if (!isFragment(item)) {
        // A reference is drawn over those of its participants that there are.
        const drawn = isMessage(item)
          ? participants.has(item.from) && participants.has(item.to)
          : item.over.some((id) => participants.has(id));
        if (drawn) steps.push({ entry: item, fragments });
        return true;
      }
      const path = [...at, i];
      const branches = [
        { label: item.label, messages: item.messages, at: [...path, 'messages'] },
        ...(item.else ?? []).map(({ label, messages }, b) => ({
          label,
          messages,
          at: [...path, 'else', b, 'messages'],
        })),
      ];
      const enter = (branch: (typeof branches)[number]) =>
        walk(branch.messages, branch.at, [
          ...fragments,
          { fragment: item.fragment, label: branch.label },
        ]);
      const kind = item.fragment;
      if ((kind !== 'alt' && kind !== 'critical') || branches.length === 1) {
        return branches.every(enter);
      }
      if (kind === 'critical' && !enter(branches[0]!)) return false;
      const elementId = names.get(formatPath(path))!;
      const chosen = choices.get(elementId) ?? -1;
      const branch = branches[chosen];
      if (!branch) {
        choice = { fragment: kind, elementId, branches: branches.map(({ label }) => label) };
        return false;
      }
      return (kind === 'critical' && chosen === 0) || enter(branch);
    });

  walk(diagram.messages, ['messages'], []);
  return { steps, choice };
}
