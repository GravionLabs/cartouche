// The model of a sequence diagram; docs/specs/sequence-diagram-format.md describes its file. There
// are no positions: the order of the participants and messages is the layout (ADR 0002, rule 8).

import type { Annotation, NodeColor } from '@gravionlabs/cartouche-format';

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
  /** The messages are shown with numbers; absent rather than `false`. */
  readonly numbered?: boolean;
  readonly participants: readonly Participant[];
  /** Absent rather than empty. */
  readonly groups?: readonly ParticipantGroup[];
  readonly messages: readonly SequenceItem[];
  /** Absent rather than empty. */
  readonly notes?: readonly Note[];
  /** Notes with a line to an element, and frames; absent rather than empty. */
  readonly annotations?: readonly Annotation[];
}

export interface Participant {
  readonly id: string;
  readonly name: string;
  readonly kind: ParticipantKind;
}

/** Participants that stand beside each other, drawn as a named box behind them. */
export interface ParticipantGroup {
  readonly id: string;
  readonly name: string;
  readonly color?: NodeColor;
  /** The ids of its participants; a participant is in one group at most. */
  readonly participants: readonly string[];
}

/**
 * What a list of messages holds; a fragment is told apart by its field `fragment`, a reference by
 * its field `ref`.
 */
export type SequenceItem = Message | Fragment | InteractionRef;

/** An entry with an id: all but a fragment. */
export type SequenceEntry = Message | InteractionRef;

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

/** A reference to another interaction: UML's interaction use. */
export interface InteractionRef {
  readonly id: string;
  /** What it refers to. */
  readonly ref: string;
  /** The ids of the participants it is over; at least one. */
  readonly over: readonly string[];
  /** A relative path to another diagram. Only an editor opens it, when the user asks for it. */
  readonly file?: string;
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
  /**
   * The ids of the participants it stands at; at least one. Over several it reaches from the first
   * to the last of them. The file writes a single one without a list.
   */
  readonly on: readonly string[];
  /** The id of the message the note follows; absent for a note before the first message. */
  readonly after?: string;
  readonly text: string;
}

/**
 * The participants with these ids, from left to right. A reference, a note over several and a group
 * reach from the first to the last of them.
 */
export function covered<T extends { readonly id: string }>(
  participants: Iterable<T>,
  ids: readonly string[],
): T[] {
  return [...participants].filter(({ id }) => ids.includes(id));
}

export function isFragment(item: SequenceItem): item is Fragment {
  return 'fragment' in item;
}

export function isRef(item: SequenceItem): item is InteractionRef {
  return 'ref' in item;
}

export function isMessage(item: SequenceItem): item is Message {
  return 'from' in item;
}

/** The ids of all messages and references, also of those within fragments, in their order. */
export function messageIds(items: readonly SequenceItem[]): string[] {
  return items.flatMap((item) =>
    isFragment(item)
      ? [item, ...(item.else ?? [])].flatMap((branch) => messageIds(branch.messages))
      : [item.id],
  );
}
