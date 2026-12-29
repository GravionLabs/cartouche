import { comment, frame, text } from '@gravionlabs/cartouche-drawing/plantuml';
import {
  type InteractionRef,
  isFragment,
  isRef,
  type Message,
  type MessageKind,
  messageIds,
  type Note,
  type SequenceDiagram,
  type SequenceItem,
} from './model';

/** The arrow of each kind of message; `create` and `destroy` have a statement of their own. */
const ARROWS: Record<MessageKind, string> = {
  sync: '->',
  async: '->>',
  reply: '-->>',
  create: '->',
  destroy: '->',
};

/**
 * The diagram as PlantUML text between `@startuml` and `@enduml`, with the name as title.
 * Participants are named `p0`, `p1`, … in the text and labelled with their names; each kind of
 * participant is the keyword of PlantUML.
 *
 * A message with `activate` starts an activation of its receiver, which ends after the next `reply`
 * of that participant, before its destruction, or else at the end. A `reply` of a participant to
 * itself that has `activate` leaves an open activation of it as it is, as PlantUML refuses to end one
 * and start the next on the same message; its `activate` is written as a comment.
 *
 * PlantUML cannot show the following, which is written as a comment:
 *
 * - the description of the diagram
 * - the file of a reference to another interaction
 * - a reference over no known participant, and the unknown participants of any other reference
 * - a message from or to an unknown participant, and a note on one, which would otherwise invent one
 * - `create` for a participant that already took part, or that creates itself, and a second
 *   `destroy` of a participant; each is written as an ordinary message
 * - `activate` of a `reply` of a participant to itself while an activation of it is open, and of a
 *   message that destroys its receiver or reaches one that is destroyed already
 *
 * `numbered` is written as `autonumber`. A message that is written as a comment has no number there,
 * so those after it are numbered one lower than in the diagram.
 *
 * A note that follows an unknown message is written at the end. A reference over several participants
 * reaches from the first to the last of them. Left out without a comment are the ids. Line breaks
 * within a name or text become spaces.
 */
export function renderSequenceDiagramPlantUml(diagram: SequenceDiagram): string {
  const participants = new Map(
    diagram.participants.map((p, i) => [p.id, { ...p, alias: `p${i}` }]),
  );
  /** Who has a message or note so far, and therefore cannot be created any more. */
  const seen = new Set<string>();
  const destroyed = new Set<string>();
  /** How many activations of each participant are open. */
  const active = new Map<string, number>();
  const body: string[] = [];

  const deactivate = (id: string, indent: string, count = 1) => {
    const open = active.get(id) ?? 0;
    const ended = Math.min(open, count);
    for (let i = 0; i < ended; i++) {
      body.push(`${indent}deactivate ${participants.get(id)!.alias}`);
    }
    active.set(id, open - ended);
  };

  const note = ({ on, text: value }: Note, indent: string) => {
    const participant = participants.get(on);
    if (!participant) {
      body.push(`${indent}${comment(`note on unknown participant ${on}: ${value}`)}`);
      return;
    }
    seen.add(on);
    body.push(`${indent}note over ${participant.alias} : ${text(value)}`);
  };

  const notes = diagram.notes ?? [];
  const notesAfter = (id: string | undefined, indent: string) => {
    for (const n of notes) if (n.after === id) note(n, indent);
  };

  const message = ({ id, from, to, text: value, kind, activate }: Message, indent: string) => {
    const sender = participants.get(from);
    const receiver = participants.get(to);
    if (sender && receiver) {
      let destroys = false;
      if (kind === 'create') {
        if (from !== to && !seen.has(to)) body.push(`${indent}create ${receiver.alias}`);
        else body.push(`${indent}${comment(`create ${receiver.alias}, which took part already`)}`);
      } else if (kind === 'destroy') {
        if (destroyed.has(to)) {
          body.push(`${indent}${comment(`destroy ${receiver.alias}, which is destroyed already`)}`);
        } else destroys = true;
      }
      seen.add(from).add(to);
      const stays = kind === 'reply' && activate && from === to && (active.get(to) ?? 0) > 0;
      const label = value ? ` : ${text(value)}` : '';
      body.push(`${indent}${sender.alias} ${ARROWS[kind]} ${receiver.alias}${label}`);
      if (kind === 'reply' && !stays) deactivate(from, indent);
      if (destroys) {
        destroyed.add(to);
        deactivate(to, indent, Infinity);
        body.push(`${indent}destroy ${receiver.alias}`);
      }
      if (activate && stays) {
        body.push(`${indent}${comment(`activate ${receiver.alias}, which stays active`)}`);
      } else if (activate && destroyed.has(to)) {
        body.push(`${indent}${comment(`activate ${receiver.alias}, which is destroyed`)}`);
      } else if (activate) {
        active.set(to, (active.get(to) ?? 0) + 1);
        body.push(`${indent}activate ${receiver.alias}`);
      }
    } else {
      const label = value ? `: ${value}` : '';
      body.push(
        `${indent}${comment(`${kind} from ${from} to ${to}, unknown participant${label}`)}`,
      );
    }
    notesAfter(id, indent);
  };

  const reference = ({ id, ref, over, file }: InteractionRef, indent: string) => {
    const covered = [...participants.values()].filter((p) => over.includes(p.id));
    if (file) body.push(`${indent}${comment(`file of the reference below: ${file}`)}`);
    if (covered.length > 0) {
      const unknown = over.filter((p) => !participants.has(p));
      if (unknown.length > 0) {
        const ids = unknown.join(', ');
        body.push(`${indent}${comment(`unknown participants of the reference below: ${ids}`)}`);
      }
      for (const p of covered) seen.add(p.id);
      const ends = covered.length === 1 ? [covered[0]!] : [covered[0]!, covered.at(-1)!];
      body.push(`${indent}ref over ${ends.map((p) => p.alias).join(', ')} : ${text(ref)}`);
    } else {
      body.push(`${indent}${comment(`reference over no known participant: ${ref}`)}`);
    }
    notesAfter(id, indent);
  };

  const walk = (items: readonly SequenceItem[], indent: string): void => {
    for (const item of items) {
      if (!isFragment(item)) {
        if (isRef(item)) reference(item, indent);
        else message(item, indent);
        continue;
      }
      const open = (word: string, label: string | undefined) =>
        body.push(`${indent}${word}${label ? ` ${text(label)}` : ''}`);
      open(item.fragment, item.label);
      walk(item.messages, `${indent}  `);
      // PlantUML takes `else` in every kind of fragment.
      for (const branch of item.else ?? []) {
        open('else', branch.label);
        walk(branch.messages, `${indent}  `);
      }
      body.push(`${indent}end`);
    }
  };

  notesAfter(undefined, '');
  walk(diagram.messages, '');
  const messages = new Set(messageIds(diagram.messages));
  for (const n of notes) if (n.after !== undefined && !messages.has(n.after)) note(n, '');
  for (const id of active.keys()) deactivate(id, '', Infinity);

  const description = diagram.description ? [comment(`description: ${diagram.description}`)] : [];
  const head = [...participants.values()].map(
    ({ name, kind, alias }) => `${kind} "${text(name)}" as ${alias}`,
  );
  const autonumber = diagram.numbered ? ['autonumber'] : [];
  return frame(diagram.name, [...description, ...autonumber, ...head, ...body]);
}
