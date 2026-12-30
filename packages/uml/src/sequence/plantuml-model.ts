// What the reader of PlantUML sequence diagrams collects, and the diagram that is made of it.

import type { NodeColor } from '@gravionlabs/cartouche-format';
import { ids } from '@gravionlabs/cartouche-drawing/mermaid-source';
import {
  type Branch,
  type FragmentKind,
  type Message,
  type Note,
  type ParticipantGroup,
  type ParticipantKind,
  SEQUENCE_DIAGRAM_KIND,
  SEQUENCE_DIAGRAM_VERSION,
  type SequenceDiagram,
  type SequenceItem,
} from './model';

export interface Draft {
  name: string;
  kind: ParticipantKind;
  /** Where `order` places it; 0 without. */
  order: number;
}

export type DraftMessage = { -readonly [K in keyof Message]: Message[K] };

/** A reference; its participants are still the names the text uses. */
export interface DraftRef {
  id: string;
  readonly ref: string;
  readonly over: readonly string[];
}

export interface DraftBranch {
  readonly label: string;
  readonly messages: DraftItem[];
}

export interface DraftFragment {
  readonly fragment: FragmentKind;
  readonly label: string;
  readonly messages: DraftItem[];
  readonly else: DraftBranch[];
}

export type DraftItem = DraftMessage | DraftRef | DraftFragment;
export type DraftEntry = DraftMessage | DraftRef;

export interface DraftNote {
  /** Empty for a note that says only a side: it stands beside the entry before it. */
  readonly on: readonly string[];
  readonly side?: 'left' | 'right';
  readonly after: DraftEntry | undefined;
  readonly text: string;
}

export interface DraftBox {
  readonly name: string;
  readonly color?: NodeColor;
  /** The names messages use, in the order they are in the box. */
  readonly members: string[];
}

export interface Open {
  /** Absent for a box. */
  readonly draft?: DraftFragment;
  /** Only of a box. */
  readonly box?: DraftBox;
  /** Where messages go, and how many collections of the file are around that list, itself counted. */
  readonly list: DraftItem[];
  readonly depth: number;
  /** The depth of the list the block stands in. */
  readonly outer: number;
}

export interface DraftDiagram {
  readonly name: string;
  readonly numbered: boolean;
  /** By the name messages use, in the order they are first named. */
  readonly participants: ReadonlyMap<string, Draft>;
  readonly boxes: readonly DraftBox[];
  /** The box each participant is in, by the name messages use. */
  readonly boxed: ReadonlyMap<string, DraftBox>;
  readonly messages: readonly DraftItem[];
  readonly noted: readonly DraftNote[];
}

/**
 * The participants in the order of `order`, and among equals in the order they are first named, as
 * PlantUML places them. Those of a box stand beside each other where the first of them stands.
 */
function ordered({ participants, boxed }: DraftDiagram): (readonly [string, Draft])[] {
  const byOrder = <T extends readonly [string, Draft]>(entries: T[]): T[] =>
    entries.sort(([, a], [, b]) => a.order - b.order);
  const inside = new Map<DraftBox, (readonly [string, Draft])[]>();
  return byOrder([...participants]).flatMap((entry) => {
    const box = boxed.get(entry[0]);
    if (!box) return [entry];
    let members = inside.get(box);
    if (!members) {
      members = byOrder(box.members.map((key) => [key, participants.get(key)!] as const));
      inside.set(box, members);
    }
    return members[0]![0] === entry[0] ? members : [];
  });
}

/** The diagram of what was read; `lost` is told what of the boxes it has no place for. */
export function plantUmlModel(
  draft: DraftDiagram,
  lost: (what: 'boxes' | 'unnamed') => void,
): SequenceDiagram {
  const id = ids();
  const participantIds = new Map<string, string>();
  /** Where each participant stands, from the left. */
  const places = new Map<string, number>();
  const participants = ordered(draft).map(([key, { name, kind }], place) => {
    const own = id(key);
    participantIds.set(key, own);
    places.set(key, place);
    return { id: own, name, kind };
  });
  const idOf = (key: string) => participantIds.get(key)!;
  const entryIds = new Map<DraftEntry, string>();
  let messages = 0;
  let references = 0;
  const items = (list: readonly DraftItem[]): SequenceItem[] =>
    list.map((item) => {
      if ('fragment' in item) {
        const { fragment, label } = item;
        const inner = items(item.messages);
        const branches: Branch[] = item.else.map((branch) => ({
          ...(branch.label && { label: branch.label }),
          messages: items(branch.messages),
        }));
        return {
          fragment,
          ...(label && { label }),
          messages: inner,
          ...(branches.length > 0 && { else: branches }),
        };
      }
      const own = id('ref' in item ? `r${++references}` : `m${++messages}`);
      entryIds.set(item, own);
      if ('ref' in item) return { id: own, ref: item.ref, over: item.over.map(idOf) };
      return { ...item, id: own, from: idOf(item.from), to: idOf(item.to) };
    });
  const written = items(draft.messages);
  const groups = draft.boxes.flatMap(({ name, color, members }): ParticipantGroup[] => {
    if (members.length === 0) {
      lost('boxes');
      return [];
    }
    if (!name) lost('unnamed');
    const inOrder = [...members].sort((a, b) => places.get(a)! - places.get(b)!);
    return [
      {
        id: id(name || 'Group'),
        name: name || 'Group',
        ...(color && { color }),
        participants: inOrder.map(idOf),
      },
    ];
  });
  /** The end of the entry that is furthest to this side. */
  const beside = (entry: DraftEntry, side: 'left' | 'right'): string => {
    const ends = 'ref' in entry ? entry.over : [entry.from, entry.to];
    return ends.reduce((found, end) =>
      places.get(end)! < places.get(found)! === (side === 'left') ? end : found,
    );
  };
  const notes: Note[] = draft.noted.map(({ on, side, after, text }) => ({
    on: (on.length > 0 ? on : [beside(after!, side!)]).map(idOf),
    ...(after && { after: entryIds.get(after)! }),
    text,
  }));
  return {
    kind: SEQUENCE_DIAGRAM_KIND,
    version: SEQUENCE_DIAGRAM_VERSION,
    name: draft.name,
    ...(draft.numbered && { numbered: true }),
    participants,
    ...(groups.length > 0 && { groups }),
    messages: written,
    ...(notes.length > 0 && { notes }),
  };
}
