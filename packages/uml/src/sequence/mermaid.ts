import { alternativeText } from '@gravionlabs/cartouche-drawing';
import { accessibility, text, mermaidAnnotations } from '@gravionlabs/cartouche-drawing/mermaid';
import { sequenceDiagramNameOf } from './annotations';
import { BOX_TINT, channels, groupRuns } from './boxes';
import { describeSequenceDiagram } from './describe';
import {
  type FragmentKind,
  type InteractionRef,
  isFragment,
  isRef,
  type Message,
  type MessageKind,
  type Note,
  type Participant,
  type ParticipantGroup,
  covered,
  messageIds,
  type ParticipantKind,
  type SequenceDiagram,
  type SequenceItem,
} from './model';

/** The arrow of each kind of message; `create` and `destroy` have a statement of their own. */
const ARROWS: Record<MessageKind, string> = {
  sync: '->>',
  async: '-)',
  reply: '-->>',
  create: '->>',
  destroy: '->>',
};

/** The word between the branches of a fragment, where Mermaid has one. */
const BRANCHES: Partial<Record<FragmentKind, string>> = {
  alt: 'else',
  par: 'and',
  critical: 'option',
};

/**
 * The diagram as a Mermaid `sequenceDiagram`. Participants are named `p0`, `p1`, … in the text and
 * labelled with their names. A kind of participant other than `participant` and `actor` needs a
 * Mermaid with typed participants; the tests use Mermaid 12.
 *
 * A message with `activate` starts an activation of its receiver, which ends after the next `reply`
 * of that participant, before its destruction, or else at the end.
 *
 * A group is written as a `box` around its participants, with its color.
 *
 * The name of the diagram is its `accTitle`; the description and a sentence on what is drawn are its
 * `accDescr`.
 *
 * Mermaid cannot express, or this text leaves out:
 *
 * - the ids of elements
 * - a group without known participants, and a second group of a participant; a group whose
 *   participants stand apart is written as several boxes
 * - a reference to another interaction, which becomes a note over its first and last participant with
 *   its text; its file is left out
 * - further branches of `opt`, `loop` and `break`; each is written as a block of its own after the
 *   fragment
 * - a message from or to an unknown participant, which would otherwise invent one; so would a note on
 *   one, which is left out, while a note over several is written over the known ones
 * - `create` for a participant that already took part, or that creates itself, and a second `destroy`
 *   of a participant; each is written as an ordinary message
 * - the place of a created participant among the others, which follows from where it is created, and
 *   its group: Mermaid takes `create` only outside of a box
 * - line breaks within a name or text, which become spaces
 *
 * `numbered` is written as `autonumber`. A message that is left out has no number there, so those
 * after it are numbered one lower than in the diagram.
 *
 * A note that follows an unknown message is written at the end.
 */
export function renderSequenceDiagramMermaid(diagram: SequenceDiagram): string {
  const participants = new Map(
    diagram.participants.map((p, i) => [p.id, { ...p, alias: `p${i}` }]),
  );
  /** Who has a message or note so far, and therefore cannot be created any more. */
  const seen = new Set<string>();
  const created = new Set<string>();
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

  /** A note over the participants with these ids; nothing when none of them is known. */
  const over = (ids: readonly string[], value: string, indent: string) => {
    const at = covered(participants.values(), ids);
    if (at.length === 0) return;
    for (const p of at) seen.add(p.id);
    const ends = at.length === 1 ? at : [at[0]!, at.at(-1)!];
    body.push(`${indent}note over ${ends.map((p) => p.alias).join(',')}: ${text(value)}`);
  };

  const note = ({ on, text: value }: Note, indent: string) => over(on, value, indent);

  const notes = diagram.notes ?? [];
  const notesAfter = (id: string | undefined, indent: string) => {
    for (const n of notes) if (n.after === id) note(n, indent);
  };

  const message = ({ id, from, to, text: value, kind, activate }: Message, indent: string) => {
    const sender = participants.get(from);
    const receiver = participants.get(to);
    if (sender && receiver) {
      // Mermaid wants `create` and `destroy` directly before their message.
      if (kind === 'create' && from !== to && !seen.has(to)) {
        created.add(to);
        seen.add(from);
        body.push(`${indent}create ${declaration(receiver, receiver.alias)}`);
      } else if (kind === 'destroy' && !destroyed.has(to)) {
        destroyed.add(to);
        deactivate(to, indent, Infinity);
        body.push(`${indent}destroy ${receiver.alias}`);
      }
      seen.add(from).add(to);
      const label = value ? ` ${text(value)}` : '';
      body.push(`${indent}${sender.alias}${ARROWS[kind]}${receiver.alias}:${label}`);
      if (kind === 'reply') deactivate(from, indent);
      if (activate && !destroyed.has(to)) {
        active.set(to, (active.get(to) ?? 0) + 1);
        body.push(`${indent}activate ${receiver.alias}`);
      }
    }
    notesAfter(id, indent);
  };

  const reference = ({ id, ref, over: ids }: InteractionRef, indent: string) => {
    over(ids, ref, indent);
    notesAfter(id, indent);
  };

  const walk = (items: readonly SequenceItem[], indent: string): void => {
    for (const item of items) {
      if (!isFragment(item)) {
        if (isRef(item)) reference(item, indent);
        else message(item, indent);
        continue;
      }
      const { fragment } = item;
      const separator = BRANCHES[fragment];
      const open = (word: string, label: string | undefined) =>
        body.push(`${indent}${word}${label ? ` ${text(label)}` : ''}`);
      open(fragment, item.label);
      walk(item.messages, `${indent}  `);
      for (const branch of item.else ?? []) {
        if (!separator) body.push(`${indent}end`);
        open(separator ?? fragment, branch.label);
        walk(branch.messages, `${indent}  `);
      }
      body.push(`${indent}end`);
    }
  };

  notesAfter(undefined, '  ');
  walk(diagram.messages, '  ');
  const messages = new Set(messageIds(diagram.messages));
  for (const n of notes) if (n.after !== undefined && !messages.has(n.after)) note(n, '  ');
  for (const id of active.keys()) deactivate(id, '  ', Infinity);

  const declared = [...participants.values()].filter(({ id }) => !created.has(id));
  const head = groupRuns(declared, diagram.groups).flatMap(({ group, participants: inside }) =>
    group
      ? [`  ${box(group)}`, ...inside.map((p) => `    ${declaration(p, p.alias)}`), '  end']
      : inside.map((p) => `  ${declaration(p, p.alias)}`),
  );
  const alternative = alternativeText(diagram, describeSequenceDiagram(diagram));
  const lines = ['sequenceDiagram', ...accessibility(diagram.name, alternative)];
  if (diagram.numbered) lines.push('  autonumber');
  lines.push(
    ...head,
    ...body,
    ...mermaidAnnotations(diagram.annotations, sequenceDiagramNameOf(diagram)),
  );
  return `${lines.join('\n')}\n`;
}

/** Always with a color: Mermaid would take a name such as `Blue team` for a color and `team`. */
function box({ name, color }: ParticipantGroup): string {
  const fill = color ? `rgba(${[...channels(color), BOX_TINT].join(', ')})` : 'transparent';
  return `box ${fill} ${text(name)}`;
}

function declaration({ name, kind }: Participant, alias: string): string {
  const plain: ParticipantKind[] = ['actor', 'participant'];
  const head = plain.includes(kind)
    ? `${kind} ${alias}`
    : `participant ${alias}@{ "type": "${kind}" }`;
  return `${head} as ${text(name)}`;
}
