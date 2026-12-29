import { type DocumentPath, type Finding, formatPath } from '@gravionlabs/cartouche-format';
import { sequenceElements } from './elements';
import {
  type InteractionRef,
  type Message,
  type SequenceDiagram,
  type SequenceItem,
  isFragment,
  isRef,
} from './model';

export type SequenceFindingCode =
  | 'unknown-participant'
  | 'repeated-participant'
  | 'destroyed-participant'
  | 'created-participant-exists'
  | 'unknown-message'
  | 'reply-without-call'
  | 'empty-fragment'
  | 'file-not-relative';

export interface SequenceFinding extends Finding<SequenceFindingCode> {
  /** The element id of the message, fragment or note the finding is about. */
  readonly elementId: string;
  /** The value in the document the finding is about. */
  readonly path: DocumentPath;
}

/** What the messages before a place have done, on any of the ways that lead there. */
interface State {
  readonly tookPart: Set<string>;
  readonly destroyed: Set<string>;
  /** The `sync` messages, each as `callKey(from, to)`. */
  readonly calls: Set<string>;
}

/** A scheme, which a drive letter looks like too, or a leading slash or backslash. */
const NOT_RELATIVE = /^(?:[a-z][a-z0-9+.-]*:|[/\\])/i;

const callKey = (from: string, to: string): string => JSON.stringify([from, to]);

const copy = (state: State): State => ({
  tookPart: new Set(state.tookPart),
  destroyed: new Set(state.destroyed),
  calls: new Set(state.calls),
});

function add(state: State, other: State): void {
  for (const key of ['tookPart', 'destroyed', 'calls'] as const) {
    for (const value of other[key]) state[key].add(value);
  }
}

/**
 * The mistakes of a sequence diagram that can be read; docs/specs/sequence-diagram-format.md lists
 * the rules. Messages and fragments come first, in the order of the file, then notes.
 */
export function validateSequenceDiagram(diagram: SequenceDiagram): readonly SequenceFinding[] {
  const participants = new Set(diagram.participants.map(({ id }) => id));
  const elementIds = new Map(
    sequenceElements(diagram).map(({ elementId, path }) => [formatPath(path), elementId]),
  );
  const messageIds = new Set<string>();
  const findings: SequenceFinding[] = [];

  const report = (
    severity: SequenceFinding['severity'],
    code: SequenceFindingCode,
    message: string,
    element: DocumentPath,
    path: DocumentPath = element,
  ): void => {
    const elementId = elementIds.get(formatPath(element))!;
    findings.push({ severity, code, message, elementId, path });
  };

  const checkMessage = (message: Message, at: DocumentPath, state: State): void => {
    const { id, from, to, kind } = message;
    messageIds.add(id);
    for (const end of ['from', 'to'] as const) {
      if (participants.has(message[end])) continue;
      report(
        'error',
        'unknown-participant',
        `The message "${id}" refers to the unknown participant "${message[end]}" in "${end}"`,
        at,
        [...at, end],
      );
    }
    if (state.destroyed.has(to)) {
      report(
        'error',
        'destroyed-participant',
        `The message "${id}" goes to "${to}" after it was destroyed`,
        at,
        [...at, 'to'],
      );
    }
    if (kind === 'create' && state.tookPart.has(to)) {
      report(
        'error',
        'created-participant-exists',
        `The message "${id}" creates "${to}", which already took part`,
        at,
        [...at, 'to'],
      );
    }
    const known = participants.has(from) && participants.has(to);
    if (kind === 'reply' && known && !state.calls.has(callKey(to, from))) {
      report(
        'warning',
        'reply-without-call',
        `The reply "${id}" has no earlier "sync" message from "${to}" to "${from}"`,
        at,
      );
    }

    // An unknown participant is reported as such and nothing else.
    for (const end of [from, to]) if (participants.has(end)) state.tookPart.add(end);
    if (kind === 'destroy' && participants.has(to)) state.destroyed.add(to);
    if (kind === 'sync') state.calls.add(callKey(from, to));
  };

  const checkRef = ({ id, over, file }: InteractionRef, at: DocumentPath, state: State): void => {
    messageIds.add(id);
    over.forEach((end, i) => {
      if (participants.has(end)) {
        state.tookPart.add(end);
        return;
      }
      report(
        'error',
        'unknown-participant',
        `The reference "${id}" refers to the unknown participant "${end}" in "over"`,
        at,
        [...at, 'over', i],
      );
    });
    if (file !== undefined && NOT_RELATIVE.test(file)) {
      report(
        'warning',
        'file-not-relative',
        `The file "${file}" of the reference "${id}" is not a relative path`,
        at,
        [...at, 'file'],
      );
    }
  };

  const walk = (items: readonly SequenceItem[], at: DocumentPath, state: State): void => {
    items.forEach((item, i) => {
      const path = [...at, i];
      if (!isFragment(item)) {
        if (isRef(item)) checkRef(item, path, state);
        else checkMessage(item, path, state);
        return;
      }
      const branches = [
        { messages: item.messages, path: [...path, 'messages'] },
        ...(item.else ?? []).map(({ messages }, j) => ({
          messages,
          path: [...path, 'else', j, 'messages'],
        })),
      ];
      if (branches.every(({ messages }) => messages.length === 0)) {
        report('info', 'empty-fragment', `The "${item.fragment}" fragment has no messages`, path);
      }
      // The branches of a `par` all run, one after the other as far as these rules go.
      if (item.fragment === 'par') {
        for (const branch of branches) walk(branch.messages, branch.path, state);
        return;
      }
      // Any other branches exclude each other: each starts from the state before the fragment. The
      // first branch of a `critical` always runs, and its options start from the state after it.
      let excluding = branches;
      if (item.fragment === 'critical') {
        const [first, ...options] = branches;
        walk(first!.messages, first!.path, state);
        excluding = options;
      }
      const after = excluding.map((branch) => {
        const own = copy(state);
        walk(branch.messages, branch.path, own);
        return own;
      });
      // A `break` ends the enclosing fragment, so what follows never comes after it.
      if (item.fragment !== 'break') for (const own of after) add(state, own);
    });
  };

  walk(diagram.messages, ['messages'], {
    tookPart: new Set(),
    destroyed: new Set(),
    calls: new Set(),
  });

  diagram.notes?.forEach(({ on, after }, i) => {
    const at = ['notes', i];
    on.forEach((end, j) => {
      // The file has no list for a single participant.
      const path = on.length === 1 ? [...at, 'on'] : [...at, 'on', j];
      if (on.indexOf(end) < j) {
        const message = `A note names the participant "${end}" more than once`;
        report('warning', 'repeated-participant', message, at, path);
      } else if (!participants.has(end)) {
        const message = `A note is on the unknown participant "${end}"`;
        report('error', 'unknown-participant', message, at, path);
      }
    });
    if (after !== undefined && !messageIds.has(after)) {
      report('error', 'unknown-message', `A note follows the unknown message "${after}"`, at, [
        ...at,
        'after',
      ]);
    }
  });

  return findings;
}
