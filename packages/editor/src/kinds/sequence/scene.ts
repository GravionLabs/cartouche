// What the canvas shows of a sequence diagram: every place comes from the layout of the core.
import {
  isFragment,
  layoutSequenceDiagram,
  type Fragment,
  PARTICIPANT_ICONS,
  SEQUENCE_MESSAGE_STYLES,
  textSize,
  type Message,
  type MessageKind,
  type ParticipantKind,
  type SequenceDiagram,
  type SequenceItem,
} from '@gravionlabs/cartouche-uml';
import type { Rect } from '@gravionlabs/cartouche-format';
import type { CanvasConnection, CanvasGroup, CanvasNode } from '../../canvas/canvas-model';
import { fragmentsOf, notesOf } from './edits';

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
  /** Text to the right of the loop of a message to oneself; otherwise centered above the arrow. */
  readonly textLeft?: number;
  readonly width: number;
  readonly height: number;
}

export interface NoteNode extends CanvasNode {
  readonly type: 'note';
  readonly text: string;
  readonly width: number;
  readonly height: number;
}

export type SequenceNode = ParticipantNode | MessageNode | NoteNode;

/** The frame of a fragment; it lies behind the lifelines, a nested one above the one around it. */
export interface FrameGroup extends CanvasGroup {
  readonly operator: string;
  /** The condition of the first branch. */
  readonly condition?: string;
  /** The line above each further branch, below the top of the frame. */
  readonly dividers: readonly { readonly y: number; readonly condition?: string }[];
}

export interface Scene {
  readonly groups: readonly FrameGroup[];
  readonly nodes: readonly SequenceNode[];
  readonly connections: readonly CanvasConnection[];
}

const KINDS: Readonly<Record<MessageKind, string>> = {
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

export function buildScene(diagram: SequenceDiagram): Scene {
  const layout = layoutSequenceDiagram(diagram);
  const names = new Map(diagram.participants.map(({ id, name }) => [id, name]));
  // What has no place, because it names something unknown, is not shown.
  const messages = messagesOf(diagram.messages).filter(({ id }) => layout.routes.has(id));

  const frames = fragmentsOf(diagram);
  const groups = frames.map(({ fragment, elementId }): FrameGroup => {
    const box = layout.elements.get(elementId)!;
    const branches = fragment.else ?? [];
    const conditions = [fragment, ...branches].flatMap(({ label }) => label ?? []);
    return {
      id: elementId,
      // The innermost of those before it that hold it.
      parentId: frames.filter((other) => holds(other.fragment, fragment)).at(-1)?.elementId,
      position: { x: box.x, y: box.y },
      size: { width: box.width, height: box.height },
      label: [`Fragment ${fragment.fragment}`, ...conditions.map((c) => `[${c}]`)].join(' '),
      draggable: false,
      operator: fragment.fragment,
      condition: fragment.label,
      dividers: layout.dividers.get(elementId)!.map((line, i) => ({
        y: line - box.y,
        condition: branches[i]?.label,
      })),
    };
  });
  const labelBoxes = groups.flatMap(labelsOf);

  const participants = diagram.participants.map(({ id, name, kind }, index): ParticipantNode => {
    const box = layout.elements.get(id)!;
    const line = layout.lifelines.get(id)!;
    return {
      type: 'participant',
      id,
      position: { x: box.x, y: box.y },
      label: `${PARTICIPANTS[kind]} ${name}, participant ${index + 1} of ${diagram.participants.length}`,
      className: 'cx-seq-participant',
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
    return {
      type: 'message',
      id,
      position: { x: box.x, y: box.y },
      label:
        `Message ${index + 1} of ${messages.length}: ${text || 'no text'}, ${KINDS[kind]} ` +
        `from ${names.get(from)} to ${names.get(to)}`,
      className: 'cx-seq-message',
      text,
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
        label: `Note at ${names.get(note.on)}: ${note.text}`,
        className: 'cx-seq-note',
        // No line ends at a note; without ports the canvas would take it for an end.
        ports: [],
        draggable: false,
        text: note.text,
        width: box.width,
        height: box.height,
      },
    ];
  });

  return { groups, nodes: [...participants, ...nodes, ...notes], connections };
}

/** All messages in the order of the file. */
const messagesOf = (items: readonly SequenceItem[]): Message[] =>
  items.flatMap((item) =>
    isFragment(item)
      ? [item, ...(item.else ?? [])].flatMap((branch) => messagesOf(branch.messages))
      : [item],
  );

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
