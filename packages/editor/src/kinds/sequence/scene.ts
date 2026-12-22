// What the canvas shows of a sequence diagram: every place comes from the layout of the core.
// Fragments and notes take their room but are not shown.
import {
  isFragment,
  layoutSequenceDiagram,
  PARTICIPANT_ICONS,
  SEQUENCE_MESSAGE_STYLES,
  type Message,
  type MessageKind,
  type ParticipantKind,
  type SequenceDiagram,
  type SequenceItem,
} from '@gravionlabs/cartouche-uml';
import type { CanvasConnection, CanvasNode } from '../../canvas/canvas-model';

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
  /** Relative to the top left corner of the head. */
  readonly activations: readonly {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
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

export type SequenceNode = ParticipantNode | MessageNode;

export interface Scene {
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
      activations: layout.activations
        .filter((activation) => activation.participant === id)
        .map(({ rect }) => ({ ...rect, x: rect.x - box.x, y: rect.y - box.y })),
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

  return { nodes: [...participants, ...nodes], connections };
}

/** All messages in the order of the file. */
const messagesOf = (items: readonly SequenceItem[]): Message[] =>
  items.flatMap((item) =>
    isFragment(item)
      ? [item, ...(item.else ?? [])].flatMap((branch) => messagesOf(branch.messages))
      : [item],
  );
