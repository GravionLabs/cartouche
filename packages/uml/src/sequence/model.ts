// The model of a sequence diagram; docs/specs/sequence-diagram-format.md describes its file. There
// are no positions: the order of the participants and messages is the layout (ADR 0002, rule 8).

export const SEQUENCE_DIAGRAM_KIND = 'sequence-diagram';

/** The version of the format that is written (ADR 0002, rule 3). */
export const SEQUENCE_DIAGRAM_VERSION = 1;

export const PARTICIPANT_KINDS = [
  'actor',
  'participant',
  'boundary',
  'control',
  'entity',
  'database',
] as const;
export type ParticipantKind = (typeof PARTICIPANT_KINDS)[number];

export const MESSAGE_KINDS = ['sync', 'async', 'reply', 'create', 'destroy'] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

export const FRAGMENT_KINDS = ['alt', 'opt', 'loop', 'par', 'break', 'critical'] as const;
export type FragmentKind = (typeof FRAGMENT_KINDS)[number];

export interface SequenceDiagram {
  readonly kind: typeof SEQUENCE_DIAGRAM_KIND;
  readonly version: typeof SEQUENCE_DIAGRAM_VERSION;
  readonly name: string;
  readonly description?: string;
  readonly participants: readonly Participant[];
  readonly messages: readonly SequenceItem[];
  /** Absent rather than empty. */
  readonly notes?: readonly Note[];
}

export interface Participant {
  readonly id: string;
  readonly name: string;
  readonly kind: ParticipantKind;
}

/** What a list of messages holds; a fragment is told apart by its field `fragment`. */
export type SequenceItem = Message | Fragment;

export interface Message {
  readonly id: string;
  /** The id of a participant. */
  readonly from: string;
  /** The id of a participant. */
  readonly to: string;
  readonly text?: string;
  readonly kind: MessageKind;
  /** Absent rather than `false`. */
  readonly activate?: boolean;
}

export interface Fragment {
  readonly fragment: FragmentKind;
  readonly label?: string;
  readonly messages: readonly SequenceItem[];
  /** The further branches; absent rather than empty. */
  readonly else?: readonly Branch[];
}

export interface Branch {
  readonly label?: string;
  readonly messages: readonly SequenceItem[];
}

export interface Note {
  /** The id of a participant. */
  readonly on: string;
  /** The id of the message the note follows; absent for a note before the first message. */
  readonly after?: string;
  readonly text: string;
}

export function isFragment(item: SequenceItem): item is Fragment {
  return 'fragment' in item;
}

/** The ids of all messages, also of those within fragments, in their order. */
export function messageIds(items: readonly SequenceItem[]): string[] {
  return items.flatMap((item) =>
    isFragment(item)
      ? [item, ...(item.else ?? [])].flatMap((branch) => messageIds(branch.messages))
      : [item.id],
  );
}
