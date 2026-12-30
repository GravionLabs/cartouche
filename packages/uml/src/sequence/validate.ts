import {
  type AnnotationFindingCode,
  annotationFindings,
  type DocumentPath,
  type Finding,
  type Severity,
  formatPath,
  isRelativePath,
} from '@gravionlabs/cartouche-format';
import { sequenceDiagramAnnotations } from './annotations';
import { sequenceElements } from './elements';
import {
  type InteractionRef,
  type Message,
  type ParticipantGroup,
  type SequenceDiagram,
  type SequenceItem,
  isFragment,
  isRef,
} from './model';

/** The severity of each code; docs/guide/lint-rules.md lists them. */
export const SEQUENCE_FINDING_SEVERITY = {
  'unknown-participant': 'error',
  'repeated-participant': 'warning',
  'participant-in-two-groups': 'error',
  'group-apart': 'error',
  'empty-group': 'warning',
  'destroyed-participant': 'error',
  'created-participant-exists': 'error',
  'unknown-message': 'error',
  'reply-without-call': 'warning',
  'empty-fragment': 'info',
  'file-not-relative': 'warning',
  // These two come from `linked-files.ts`, as they need more than the diagram.
  'file-not-found': 'warning',
  'file-not-a-sequence-diagram': 'warning',
} as const satisfies Record<string, Severity>;

export type SequenceFindingCode = keyof typeof SEQUENCE_FINDING_SEVERITY;

export interface SequenceFinding extends Finding<SequenceFindingCode | AnnotationFindingCode> {
  /** The element id of the group, message, fragment, note or frame the finding is about. */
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
 * the rules. Groups come first, then messages and fragments, in the order of the file, then notes,
 * and the notes and frames of `annotations` last.
 */
export function validateSequenceDiagram(diagram: SequenceDiagram): readonly SequenceFinding[] {
  const participants = new Map(diagram.participants.map(({ id }, i) => [id, i]));
  const elementIds = new Map(
    sequenceElements(diagram).map(({ elementId, path }) => [formatPath(path), elementId]),
  );
  const messageIds = new Set<string>();
  const findings: SequenceFinding[] = [];

  const report = (
    code: SequenceFindingCode,
    message: string,
    element: DocumentPath,
    path: DocumentPath = element,
  ): void => {
    const elementId = elementIds.get(formatPath(element))!;
    findings.push({ severity: SEQUENCE_FINDING_SEVERITY[code], code, message, elementId, path });
  };

  /** The group each participant is in, the first of several. */
  const groupOf = new Map<string, string>();
  const checkGroup = ({ id, participants: members }: ParticipantGroup, at: DocumentPath): void => {
    if (members.length === 0) {
      report('empty-group', `The group "${id}" has no participants`, at);
    }
    members.forEach((member, i) => {
      const path = [...at, 'participants', i];
      const other = groupOf.get(member);
      if (members.indexOf(member) < i) {
        const message = `The group "${id}" names the participant "${member}" more than once`;
        report('repeated-participant', message, at, path);
      } else if (!participants.has(member)) {
        const message = `The group "${id}" refers to the unknown participant "${member}"`;
        report('unknown-participant', message, at, path);
      } else if (other !== undefined) {
        const message = `The participant "${member}" is in the group "${other}" and in "${id}"`;
        report('participant-in-two-groups', message, at, path);
      } else {
        groupOf.set(member, id);
      }
    });
    const places = [...new Set(members)].flatMap((member) => participants.get(member) ?? []);
    if (places.length > 0 && Math.max(...places) - Math.min(...places) >= places.length) {
      report(
        'group-apart',
        `The participants of the group "${id}" do not stand beside each other`,
        at,
        [...at, 'participants'],
      );
    }
  };
  diagram.groups?.forEach((group, i) => checkGroup(group, ['groups', i]));

  const checkMessage = (message: Message, at: DocumentPath, state: State): void => {
    const { id, from, to, kind } = message;
    messageIds.add(id);
    for (const end of ['from', 'to'] as const) {
      if (participants.has(message[end])) continue;
      report(
        'unknown-participant',
        `The message "${id}" refers to the unknown participant "${message[end]}" in "${end}"`,
        at,
        [...at, end],
      );
    }
    if (state.destroyed.has(to)) {
      report(
        'destroyed-participant',
        `The message "${id}" goes to "${to}" after it was destroyed`,
        at,
        [...at, 'to'],
      );
    }
    if (kind === 'create' && state.tookPart.has(to)) {
      report(
        'created-participant-exists',
        `The message "${id}" creates "${to}", which already took part`,
        at,
        [...at, 'to'],
      );
    }
    const known = participants.has(from) && participants.has(to);
    if (kind === 'reply' && known && !state.calls.has(callKey(to, from))) {
      report(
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
        'unknown-participant',
        `The reference "${id}" refers to the unknown participant "${end}" in "over"`,
        at,
        [...at, 'over', i],
      );
    });
    if (file !== undefined && !isRelativePath(file)) {
      report(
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
        report('empty-fragment', `The "${item.fragment}" fragment has no messages`, path);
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
        report('repeated-participant', message, at, path);
      } else if (!participants.has(end)) {
        const message = `A note is on the unknown participant "${end}"`;
        report('unknown-participant', message, at, path);
      }
    });
    if (after !== undefined && !messageIds.has(after)) {
      report('unknown-message', `A note follows the unknown message "${after}"`, at, [
        ...at,
        'after',
      ]);
    }
  });

  findings.push(...annotationFindings(diagram, sequenceDiagramAnnotations.targets(diagram)));
  return findings;
}
