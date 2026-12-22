// The way of a reader through a sequence diagram, message by message.
// Follows the idea of packages/core/src/walkthrough.ts of GravionLabs/ariadne at 58d8016.
import { formatPath, type DocumentPath } from '@gravionlabs/cartouche-format';
import { sequenceElements } from './elements';
import {
  type FragmentKind,
  isFragment,
  type Message,
  type SequenceDiagram,
  type SequenceItem,
} from './model';

/** The fragment, and the branch of it, a message is in. */
export interface WalkContext {
  readonly fragment: FragmentKind;
  /** The condition of the branch. */
  readonly label?: string;
}

export interface WalkStep {
  readonly message: Message;
  /** The fragments around the message, the outermost first. */
  readonly fragments: readonly WalkContext[];
}

/** An `alt` with several branches, of which the reader has to choose one to go on. */
export interface WalkChoice {
  /** The element id of the fragment. */
  readonly elementId: string;
  /** The conditions of its branches, in their order. */
  readonly branches: readonly (string | undefined)[];
}

export interface Walk {
  readonly steps: readonly WalkStep[];
  /** What follows the last step; absent when the walk reaches the end of the diagram. */
  readonly choice?: WalkChoice;
}

/**
 * The messages in the order a reader goes through them. Every fragment is entered where it stands,
 * with all its branches, and a `loop` runs once. Only of an `alt` with several branches one is
 * taken: the one `choices` names by the element id of the fragment. Without it the walk stops
 * there. What is not drawn, such as a message to an unknown participant, is left out.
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
        if (participants.has(item.from) && participants.has(item.to)) {
          steps.push({ message: item, fragments });
        }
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
      let taken = branches;
      if (item.fragment === 'alt' && branches.length > 1) {
        const elementId = names.get(formatPath(path))!;
        const branch = branches[choices.get(elementId) ?? -1];
        if (!branch) {
          choice = { elementId, branches: branches.map(({ label }) => label) };
          return false;
        }
        taken = [branch];
      }
      return taken.every((branch) =>
        walk(branch.messages, branch.at, [
          ...fragments,
          { fragment: item.fragment, label: branch.label },
        ]),
      );
    });

  walk(diagram.messages, ['messages'], []);
  return { steps, choice };
}
