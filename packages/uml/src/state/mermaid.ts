import { alternativeText } from '@gravionlabs/cartouche-drawing';
import { accessibility, text, mermaidAnnotations } from '@gravionlabs/cartouche-drawing/mermaid';
import type { Annotation, Direction } from '@gravionlabs/cartouche-format';
import { stateDiagramNameOf } from './annotations';
import { describeStateDiagram } from './describe';
import { stateTexts, transitionLabel } from './labels';
import type { State, StateDiagram, Transition } from './model';
import { parentsShown } from './nesting';
import { pseudostateOf } from './pseudostates';

const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'TB',
  'bottom-top': 'BT',
  'left-right': 'LR',
  'right-left': 'RL',
};

/**
 * The diagram as a Mermaid `stateDiagram-v2`. States are named `s0`, `s1`, … in the text and labelled
 * with their names; initial and final states are `[*]`; a choice, fork and join have the stereotype of their name. Mermaid
 * has no history: it is a state named `H`, which a comment says.
 * A note of `annotations` to a state is a `note right of`; every other one and every frame is a
 * comment.
 * docs/specs/state-diagram-format.md says what Mermaid cannot show and what this text leaves out.
 */
export function renderStateDiagramMermaid(diagram: StateDiagram): string {
  const { states, transitions } = diagram;
  const byId = new Map(states.map((state) => [state.id, state]));
  const aliases = new Map(states.map(({ id }, i) => [id, `s${i}`]));
  const parents = parentsShown(states);

  const nameOf = (id: string) => {
    const state = byId.get(id);
    if (!state) return `${safe(id)} (unknown)`;
    return state.name ? safe(state.name) : `the ${pseudostateOf(state)?.noun} ${safe(id)}`;
  };
  const comments: string[] = [];
  /** The lines of the transitions that are shown, by the state they lie in. */
  const shown = new Map<string | undefined, string[]>();
  /** The initial and final states that a shown transition starts or ends at. */
  const connected = new Set<string>();

  for (const transition of transitions) {
    const from = byId.get(transition.from);
    const to = byId.get(transition.to);
    const label = labelOf(transition);
    const problem = whyNotShown(from, to, parents);
    if (problem !== undefined) {
      comments.push(
        `  %% not shown: transition ${safe(transition.id)} from ${nameOf(transition.from)}` +
          ` to ${nameOf(transition.to)}${label && ` with ${label}`}, ${problem}`,
      );
      continue;
    }
    const end = (state: State) => {
      // What has no statement of its own is `[*]`.
      const pseudostate = pseudostateOf(state);
      if (!pseudostate || pseudostate.mermaid) return aliases.get(state.id)!;
      connected.add(state.id);
      return '[*]';
    };
    const line = `${end(from!)} --> ${end(to!)}${label && ` : ${label}`}`;
    const parent = parents.get(from!.id);
    shown.set(parent, [...(shown.get(parent) ?? []), line]);
  }

  // Pseudostates have no place for a text; `[*]` needs a transition to be there at all.
  for (const state of states) {
    const pseudostate = pseudostateOf(state);
    if (!pseudostate) continue;
    const texts = [...(state.name ? [state.name] : []), ...stateTexts(state)].map(safe);
    if (texts.length > 0) {
      comments.push(`  %% text of ${pseudostate.noun} ${safe(state.id)}: ${texts.join('; ')}`);
    }
    if (pseudostate.mermaid && 'standIn' in pseudostate.mermaid) {
      comments.push(
        `  %% Mermaid has no ${pseudostate.noun}: ${safe(state.id)} is written as a state named` +
          ` ${pseudostate.mermaid.standIn}`,
      );
    }
    if (!pseudostate.mermaid && !connected.has(state.id)) {
      comments.push(`  %% not shown: ${pseudostate.noun} ${safe(state.id)} without a transition`);
    }
  }

  const children = new Map<string | undefined, State[]>();
  for (const state of states) {
    const pseudostate = pseudostateOf(state);
    if (pseudostate && !pseudostate.mermaid) continue;
    const parent = parents.get(state.id);
    children.set(parent, [...(children.get(parent) ?? []), state]);
  }

  /** The notes of the states, by the state these lie in; the other notes and frames are comments. */
  const notes = new Map<string | undefined, string[]>();
  const commented: Annotation[] = [];
  for (const annotation of diagram.annotations ?? []) {
    const state = annotation.type === 'note' ? byId.get(annotation.to ?? '') : undefined;
    const pseudostate = state && pseudostateOf(state);
    // What is `[*]` has no name a note could be written to.
    if (annotation.type !== 'note' || !state || (pseudostate && !pseudostate.mermaid)) {
      commented.push(annotation);
      continue;
    }
    // On one line, which the reader leaves out, where a block after `}` would be texts of the state.
    const line = `note right of ${aliases.get(state.id)!} : ${safe(annotation.text)}`;
    const parent = parents.get(state.id);
    notes.set(parent, [...(notes.get(parent) ?? []), line]);
  }

  const block = (parent: string | undefined, indent: string): string[] => [
    ...(children.get(parent) ?? []).flatMap((state) => {
      const alias = aliases.get(state.id)!;
      const form = pseudostateOf(state)?.mermaid;
      if (form) {
        return 'standIn' in form
          ? [`${indent}state "${form.standIn}" as ${alias}`]
          : [`${indent}state ${alias} ${form.stereotype}`];
      }
      const head = `${indent}state "${safe(state.name ?? state.id)}" as ${alias}`;
      const texts = linesOf(state);
      const inside = block(state.id, `${indent}  `);
      if (inside.length === 0) {
        return [head, ...texts.map((line) => `${indent}${alias} : ${line}`)];
      }
      // Mermaid refuses a description of a state with others inside, so it is a note.
      const note =
        texts.length === 0
          ? []
          : [
              `${indent}note right of ${alias}`,
              // `end note` would end the note early.
              ...texts.map((line) => `${indent}  ${line.replace(/(end) (?=note)/gi, '$1#32;')}`),
              `${indent}end note`,
            ];
      return [`${head} {`, ...inside, `${indent}}`, ...note];
    }),
    ...(shown.get(parent) ?? []).map((line) => `${indent}${line}`),
    ...(notes.get(parent) ?? []).map((line) => `${indent}${line}`),
  ];

  const lines = ['stateDiagram-v2'];
  const alternative = alternativeText(diagram, describeStateDiagram(diagram));
  lines.push(...accessibility(diagram.name, alternative).map(withoutDirection));
  if (diagram.direction) lines.push(`  direction ${DIRECTIONS[diagram.direction]}`);
  comments.push(...mermaidAnnotations(commented, stateDiagramNameOf(diagram)));
  lines.push(...block(undefined, '  '), ...comments);
  return `${lines.join('\n')}\n`;
}

/** A `/` of a trigger is a code, so that the reader does not take it for the start of the action. */
function labelOf(transition: Transition): string {
  const trigger = transition.trigger && safe(transition.trigger).replaceAll('/', '#47;');
  const rest = transitionLabel({ ...transition, trigger: undefined }, safe);
  return [trigger, rest].filter(Boolean).join(' ');
}

/**
 * The lines of a state. A description that looks like an activity starts with a code, so that the
 * reader takes it for the description it is.
 */
function linesOf(state: State): string[] {
  const lines = stateTexts(state).map(safe);
  if (state.description && /^\s*(entry|do|exit)\s*\//.test(state.description)) {
    lines[0] = lines[0]!.replace(/^./, (first) => `#${first.charCodeAt(0)};`);
  }
  return lines;
}

function whyNotShown(
  from: State | undefined,
  to: State | undefined,
  parents: ReadonlyMap<string, string>,
): string | undefined {
  if (!from || !to) return 'a state it names does not exist';
  if (from.type === 'final') return 'it starts at a final state';
  if (to.type === 'initial') return 'it ends at an initial state';
  if (parents.get(from.id) !== parents.get(to.id)) return 'its states lie in different states';
  return undefined;
}

/**
 * A name or text. Mermaid reads `direction tb` in any case as a statement, wherever it stands, and
 * takes a list at the start of a label as Markdown that it cannot draw.
 */
function safe(value: string): string {
  // Mermaid refuses an empty name, so a text of only spaces is one that does not break.
  return withoutDirection(text(value.trim()) || '#160;')
    .replace(/^([-+])/, (sign) => `#${sign.charCodeAt(0)};`)
    .replace(/^(\d+)\./, '$1#46;');
}

function withoutDirection(line: string): string {
  return line.replace(/(direction) (?=tb|bt|lr|rl)/gi, '$1#32;');
}
