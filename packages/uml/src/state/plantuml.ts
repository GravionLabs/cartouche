import { comment, frame, text, plantUmlAnnotations } from '@gravionlabs/cartouche-drawing/plantuml';
import type { Annotation, Direction } from '@gravionlabs/cartouche-format';
import { stateDiagramNameOf } from './annotations';
import { stateTexts, transitionLabel } from './labels';
import type { State, StateDiagram } from './model';
import { parentsShown } from './nesting';
import { pseudostateOf } from './pseudostates';

/** PlantUML lays out downwards or to the right only. */
const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'top to bottom direction',
  'bottom-top': 'top to bottom direction',
  'left-right': 'left to right direction',
  'right-left': 'left to right direction',
};

/**
 * The diagram as PlantUML text between `@startuml` and `@enduml`, with the name as title. States are
 * named `s0`, `s1`, … in the text and labelled with their names. A state that others lie in is a
 * block around them. Pseudostates are states of their own with `<<start>>`, `<<end>>`,
 * `<<choice>>`, `<<fork>>` or `<<join>>`, not `[*]`, so that a transition can lead to or from one across the border
 * of a block. A history is `[H]` of the block it lies in, `s0[H]`, and has no statement of its own.
 *
 * A note of `annotations` to a state is a `note right of`; every other one and every frame is a
 * comment, as is a note to a history.
 *
 * PlantUML cannot show the following, which is written as a comment:
 *
 * - the description of the diagram
 * - the directions `bottom-top` and `right-left`; the layout goes down or to the right instead
 * - the name, description and activities of a pseudostate
 * - a `parent` that names no state of the type `state`, or that leads in a circle back to the state
 *   itself; the state lies outside every block
 * - a transition whose `from` or `to` names no state, which would otherwise invent one
 * - a history that no transition starts or ends at
 *
 * Left out without a comment are what only Cartouche uses: ids, positions and spacing, and the
 * colors, as the text has no styles. Line breaks within a name or text become spaces.
 */
export function renderStateDiagramPlantUml(diagram: StateDiagram): string {
  const { states, transitions, direction } = diagram;
  const lines: string[] = [];
  if (diagram.description) lines.push(comment(`description: ${diagram.description}`));
  if (direction === 'bottom-top' || direction === 'right-left') {
    lines.push(comment(`direction: ${direction}`));
  }
  if (direction) lines.push(DIRECTIONS[direction]);

  const aliases = new Map(states.map(({ id }, i) => [id, `s${i}`]));
  const parents = parentsShown(states);
  const children = new Map<string | undefined, State[]>();
  for (const state of states) {
    const parent = parents.get(state.id);
    const siblings = children.get(parent);
    if (siblings) siblings.push(state);
    else children.set(parent, [state]);
  }

  // What the transitions call each state.
  const ends = new Map(aliases);
  for (const state of states) {
    if (state.type !== 'history') continue;
    const parent = parents.get(state.id);
    ends.set(state.id, `${parent === undefined ? '' : aliases.get(parent)!}[H]`);
  }
  const connected = new Set(
    transitions
      .filter(({ from, to }) => ends.has(from) && ends.has(to))
      .flatMap(({ from, to }) => [from, to]),
  );

  const block = (parent: string | undefined, indent: string): string[] =>
    (children.get(parent) ?? []).flatMap((state) => {
      const alias = aliases.get(state.id)!;
      const own: string[] = [];
      if (state.parent !== undefined && parent === undefined) {
        own.push(`${indent}${comment(`parent of ${alias} not shown: ${state.parent}`)}`);
      }
      const texts = stateTexts(state);
      const pseudostate = pseudostateOf(state);
      if (pseudostate) {
        const hidden = [...(state.name ? [state.name] : []), ...texts];
        if (hidden.length > 0) {
          own.push(`${indent}${comment(`text of ${ends.get(state.id)!}: ${hidden.join('; ')}`)}`);
        }
        if (pseudostate.plantUml) {
          return [...own, `${indent}state ${alias} ${pseudostate.plantUml}`];
        }
        if (!connected.has(state.id)) {
          const note = `${pseudostate.noun} ${state.id} without a transition: not shown`;
          own.push(`${indent}${comment(note)}`);
        }
        return own;
      }
      const head = `${indent}state "${text(state.name ?? state.id)}" as ${alias}`;
      const inside = block(state.id, `${indent}  `);
      own.push(...(inside.length === 0 ? [head] : [`${head} {`, ...inside, `${indent}}`]));
      return [...own, ...texts.map((line) => `${indent}${alias} : ${text(line)}`)];
    });
  lines.push(...block(undefined, ''));

  // After all states, so that none is made anew within a block by a transition that names it.
  for (const transition of transitions) {
    const from = ends.get(transition.from);
    const to = ends.get(transition.to);
    const label = transitionLabel(transition, text);
    if (!from || !to) {
      const named = `from ${transition.from} to ${transition.to}`;
      const shown = transitionLabel(transition, (value) => value);
      lines.push(comment(`transition ${named}${shown && ` with ${shown}`}: unknown state`));
      continue;
    }
    lines.push(`${from} --> ${to}${label && ` : ${label}`}`);
  }
  const commented: Annotation[] = [];
  for (const annotation of diagram.annotations ?? []) {
    // A history has no statement of its own, so a note has nothing to stand beside.
    const state = states.find(({ id }) => annotation.type === 'note' && id === annotation.to);
    if (annotation.type === 'note' && state && state.type !== 'history') {
      lines.push(`note right of ${aliases.get(state.id)!} : ${text(annotation.text)}`);
    } else commented.push(annotation);
  }
  lines.push(...plantUmlAnnotations(commented, stateDiagramNameOf(diagram)));
  return frame(diagram.name, lines);
}
