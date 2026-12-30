// What the canvas shows of a sequence diagram: every place comes from the layout of the core.
import {
  covered,
  isFragment,
  layoutSequenceDiagram,
  messageNumbers,
  numberedText,
  participantsOf,
  type Fragment,
  PARTICIPANT_ICONS,
  SEQUENCE_MESSAGE_STYLES,
  textSize,
  type MessageKind,
  type ParticipantKind,
  type SequenceDiagram,
} from '@gravionlabs/cartouche-uml';
import type { Rect } from '@gravionlabs/cartouche-format';
import type { CanvasConnection, CanvasGroup, CanvasNode } from '../../canvas/canvas-model';
import { accentOf } from '../../canvas/accent';
import { entriesIn, fragmentsOf, messagesIn, notesOf, refsIn } from './edits';

/** Room below the arrow of a message, so that the line lies inside its node. */
const BELOW = 6;

export interface ParticipantNode extends CanvasNode {
  readonly type: 'participant';
  readonly name: string;
  /** The `d` of the symbol of its kind; absent for a plain participant. */
  readonly icon?: string;
  readonly width: number;
  readonly height: number;
  /** How far the lifeline reaches below the head. */
  readonly lifeline: number;
  /** A CSS mask that leaves out the lifeline where the label of a frame is. */
  readonly lifelineMask?: string;
  /** Relative to the top left corner of the head. */
  readonly activations: readonly {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly mask?: string;
  }[];
  /** Where `destroy` arrows end on the lifeline, below the top of the head. */
  readonly crosses: readonly number[];
}

export interface MessageNode extends CanvasNode {
  readonly type: 'message';
  readonly text: string;
  /** The text as it is shown, with the number of a numbered diagram at its start. */
  readonly shown: string;
  /** Text to the right of the loop of a message to oneself; otherwise centered above the arrow. */
  readonly textLeft?: number;
  readonly width: number;
  readonly height: number;
}

/** The frame of a reference to another interaction; it covers the lifelines it is over. */
export interface ReferenceNode extends CanvasNode {
  readonly type: 'reference';
  readonly text: string;
  readonly width: number;
  readonly height: number;
}

export interface NoteNode extends CanvasNode {
  readonly type: 'note';
  readonly text: string;
  readonly width: number;
  readonly height: number;
}

export type SequenceNode = ParticipantNode | MessageNode | ReferenceNode | NoteNode;

/** The frame of a fragment; it lies behind the lifelines, a nested one above the one around it. */
export interface FrameGroup extends CanvasGroup {
  readonly type: 'fragment';
  readonly operator: string;
  /** The condition of the first branch. */
  readonly condition?: string;
  /** The line above each further branch, below the top of the frame. */
  readonly dividers: readonly { readonly y: number; readonly condition?: string }[];
}

/** The box of a group of participants, behind everything else; it is selected by its name. */
export interface ParticipantBox extends CanvasGroup {
  readonly type: 'participants';
  readonly name: string;
  /** The color of its border as a CSS value; absent for the usual one. */
  readonly accent?: string;
}

export interface Scene {
  readonly groups: readonly (ParticipantBox | FrameGroup)[];
  readonly nodes: readonly SequenceNode[];
  readonly connections: readonly CanvasConnection[];
}

export const MESSAGE_WORDS: Readonly<Record<MessageKind, string>> = {
  sync: 'synchronous message',
  async: 'asynchronous message',
  reply: 'reply',
  create: 'create message',
  destroy: 'destroy message',
};

const PARTICIPANTS: Readonly<Record<ParticipantKind, string>> = {
  actor: 'Actor',
  participant: 'Participant',
  boundary: 'Boundary',
  control: 'Control',
  entity: 'Entity',
  database: 'Database',
};

/** How far a walkthrough is. */
export interface Reached {
  /** The id of the current message or reference; absent before the first one. */
  readonly current?: string;
  /** The ids of the current one and of the earlier ones. */
  readonly seen: ReadonlySet<string>;
}

/**
 * During a walkthrough (`reached`) nothing can be dragged, the current message or reference and its
 * participants stand out, and what is not reached yet is faded.
 */
export function buildScene(diagram: SequenceDiagram, reached?: Reached): Scene {
  const layout = layoutSequenceDiagram(diagram);
  const names = new Map(diagram.participants.map(({ id, name }) => [id, name]));
  const numbers = messageNumbers(diagram);
  // What has no place, because it names something unknown, is not shown.
  const messages = messagesIn(diagram.messages).filter(({ id }) => layout.routes.has(id));

  const current = entriesIn(diagram.messages).find(({ id }) => id === reached?.current);
  const currentEnds = current ? participantsOf(current) : [];
  const refs = refsIn(diagram.messages).filter(({ id }) => layout.elements.has(id));
  const later = (id: string) => !!reached && !reached.seen.has(id);
  const marked = (name: string, mark: string | false) => (mark ? `${name} ${mark}` : name);
  const frames = fragmentsOf(diagram);
  const fragments = frames.map(({ fragment, elementId }): FrameGroup => {
    const box = layout.elements.get(elementId)!;
    const branches = fragment.else ?? [];
    const conditions = [fragment, ...branches].flatMap(({ label }) => label ?? []);
    return {
      type: 'fragment',
      id: elementId,
      // The innermost of those before it that hold it.
      parentId: frames.filter((other) => holds(other.fragment, fragment)).at(-1)?.elementId,
      position: { x: box.x, y: box.y },
      size: { width: box.width, height: box.height },
      label: [`Fragment ${fragment.fragment}`, ...conditions.map((c) => `[${c}]`)].join(' '),
      draggable: false,
      className:
        reached &&
        [fragment, ...branches].every((b) => entriesIn(b.messages).every((m) => later(m.id)))
          ? 'cx-walk-later'
          : undefined,
      operator: fragment.fragment,
      condition: fragment.label,
      dividers: layout.dividers.get(elementId)!.map((line, i) => ({
        y: line - box.y,
        condition: branches[i]?.label,
      })),
    };
  });
  const boxes = (diagram.groups ?? []).flatMap((group): ParticipantBox[] => {
    const box = layout.elements.get(group.id);
    if (!box) return [];
    const members = covered(diagram.participants, group.participants).map(({ name }) => name);
    return [
      {
        type: 'participants',
        id: group.id,
        position: { x: box.x, y: box.y },
        size: { width: box.width, height: box.height },
        label: `Group ${group.name}: ${members.join(', ')}`,
        className: 'cx-seq-group',
        draggable: false,
        name: group.name,
        accent: group.color && accentOf(group.color),
      },
    ];
  });
  // Lifelines and activations are hidden behind the labels of frames and behind references.
  const labelBoxes = [
    ...fragments.flatMap(labelsOf),
    ...refs.map(({ id }) => layout.elements.get(id)!),
  ];

  const participants = diagram.participants.map(({ id, name, kind }, index): ParticipantNode => {
    const box = layout.elements.get(id)!;
    const line = layout.lifelines.get(id)!;
    return {
      type: 'participant',
      id,
      position: { x: box.x, y: box.y },
      label: `${PARTICIPANTS[kind]} ${name}, participant ${index + 1} of ${diagram.participants.length}`,
      className: marked('cx-seq-participant', currentEnds.includes(id) && 'cx-walk-current'),
      ...(reached && { draggable: false }),
      ports: [],
      name,
      icon: kind === 'participant' ? undefined : PARTICIPANT_ICONS[kind],
      width: box.width,
      height: box.height,
      lifeline: line.bottom - line.top,
      lifelineMask: maskAround(
        { x: line.x, y: line.top, width: 1, height: line.bottom - line.top },
        labelBoxes,
      ),
      activations: layout.activations
        .filter((activation) => activation.participant === id)
        .map(({ rect }) => ({
          ...rect,
          x: rect.x - box.x,
          y: rect.y - box.y,
          mask: maskAround(rect, labelBoxes),
        })),
      crosses: messages
        .filter((message) => message.kind === 'destroy' && message.to === id)
        .map((message) => layout.routes.get(message.id)!.at(-1)!.y - box.y),
    };
  });

  const nodes = messages.map((message, index): MessageNode => {
    const { id, from, to, text = '', kind } = message;
    const box = layout.elements.get(id)!;
    const route = layout.routes.get(id)!;
    const start = route[0]!;
    const end = route.at(-1)!;
    const self = from === to;
    const number = numbers.get(id);
    return {
      type: 'message',
      id,
      position: { x: box.x, y: box.y },
      label:
        `Message ${index + 1} of ${messages.length}: ${numberedText(text || 'no text', number)}, ${MESSAGE_WORDS[kind]} ` +
        `from ${names.get(from)} to ${names.get(to)}`,
      className: marked(
        'cx-seq-message',
        (id === current?.id && 'cx-walk-current') || (later(id) && 'cx-walk-later'),
      ),
      ...(reached && { draggable: false }),
      text,
      shown: numberedText(text, number),
      textLeft: self ? Math.max(...route.map((point) => point.x)) + 8 - box.x : undefined,
      width: box.width,
      height: box.height + BELOW,
      ports: [
        {
          id: `${id}:from`,
          x: start.x - box.x,
          y: start.y - box.y,
          side: self || end.x > start.x ? 'right' : 'left',
        },
        {
          id: `${id}:to`,
          x: end.x - box.x,
          y: end.y - box.y,
          side: self || end.x < start.x ? 'right' : 'left',
        },
      ],
    };
  });

  const references = refs.map(({ id, ref, over }): ReferenceNode => {
    const box = layout.elements.get(id)!;
    const covered = diagram.participants.filter((p) => over.includes(p.id)).map((p) => p.name);
    return {
      type: 'reference',
      id,
      position: { x: box.x, y: box.y },
      label: `Reference: ${ref}, over ${covered.join(', ')}`,
      className: marked(
        'cx-seq-reference',
        (id === current?.id && 'cx-walk-current') || (later(id) && 'cx-walk-later'),
      ),
      // No line ends at it.
      ports: [],
      ...(reached && { draggable: false }),
      text: ref,
      width: box.width,
      height: box.height,
    };
  });

  const connections = nodes.map((node, i): CanvasConnection => {
    const message = messages[i]!;
    const style = SEQUENCE_MESSAGE_STYLES[message.kind];
    const [source, target] = node.ports!;
    const self = message.from === message.to;
    return {
      id: `${message.id}:line`,
      sourceId: source!.id,
      targetId: target!.id,
      route: self ? 'segment' : 'straight',
      offset: self
        ? Math.max(...layout.routes.get(message.id)!.map((p) => p.x)) -
          node.position.x -
          Math.max(source!.x, target!.x)
        : undefined,
      sides: { source: source!.side, target: target!.side },
      arrow: style.end === 'arrow' ? 'open' : 'filled',
      dashed: style.dashed,
      emphasis: message.id === current?.id ? 'current' : later(message.id) ? 'faded' : undefined,
    };
  });

  const notes = notesOf(diagram).flatMap(({ note, elementId }): NoteNode[] => {
    const box = layout.elements.get(elementId);
    if (!box) return [];
    return [
      {
        type: 'note',
        id: elementId,
        position: { x: box.x, y: box.y },
        label: `Note ${noteAt(note.on.flatMap((id) => names.get(id) ?? []))}: ${note.text}`,
        className: marked(
          'cx-seq-note',
          note.after !== undefined && later(note.after) && 'cx-walk-later',
        ),
        // No line ends at a note; without ports the canvas would take it for an end.
        ports: [],
        draggable: false,
        text: note.text,
        width: box.width,
        height: box.height,
      },
    ];
  });

  return {
    groups: [...boxes, ...fragments],
    nodes: [...participants, ...references, ...nodes, ...notes],
    connections,
  };
}

/** Whether a fragment holds another one, however deep. */
const holds = (outer: Fragment, inner: Fragment): boolean =>
  [outer, ...(outer.else ?? [])].some(({ messages }) =>
    messages.some((item) => item === inner || (isFragment(item) && holds(item, inner))),
  );

/** The height of the operator or a condition, and the room beside it, as the styles draw them. */
const LABEL_HEIGHT = 22;
const LABEL_PADDING = 8;

/** Where the texts of a frame are, in the coordinates of the diagram. */
function labelsOf({ position, operator, condition, dividers }: FrameGroup): Rect[] {
  const wide = (text: string) => textSize(text).width + LABEL_PADDING;
  const head = wide(operator) + LABEL_PADDING + (condition ? wide(`[${condition}]`) : 0);
  return [
    { x: position.x, y: position.y, width: head, height: LABEL_HEIGHT },
    ...dividers.flatMap(({ y, condition }) =>
      condition
        ? [
            {
              x: position.x,
              y: position.y + y + 2,
              width: wide(`[${condition}]`) + LABEL_PADDING,
              height: LABEL_HEIGHT,
            },
          ]
        : [],
    ),
  ];
}

/** A mask for a vertical line or bar that hides it behind the labels; absent when none is there. */
function maskAround(line: Rect, labels: readonly Rect[]): string | undefined {
  const gaps = labels
    .filter(
      (label) =>
        label.x < line.x + line.width &&
        line.x < label.x + label.width &&
        label.y < line.y + line.height &&
        line.y < label.y + label.height,
    )
    .sort((a, b) => a.y - b.y);
  if (gaps.length === 0) return undefined;
  const stops = gaps.flatMap(({ y, height }) => {
    const from = y - line.y;
    const to = from + height;
    return [`#000 ${from}px`, `transparent ${from}px`, `transparent ${to}px`, `#000 ${to}px`];
  });
  return `linear-gradient(to bottom, ${stops.join(', ')})`;
}

/** `at A` for one participant, `over A, B` for several. */
const noteAt = (names: readonly string[]): string =>
  `${names.length > 1 ? 'over' : 'at'} ${names.join(', ')}`;
