import { comment, frame, text } from '@gravionlabs/cartouche-drawing/plantuml';
import type { Direction } from '@gravionlabs/cartouche-format';
import { stateTexts, transitionLabel } from './labels';
import type { State, StateDiagram, StateType } from './model';
import { parentsShown } from './nesting';

/** PlantUML lays out downwards or to the right only. */
const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'top to bottom direction',
  'bottom-top': 'top to bottom direction',
  'left-right': 'left to right direction',
  'right-left': 'left to right direction',
};

/** The stereotype that makes a state a pseudostate. */
const PSEUDOSTATES: Record<Exclude<StateType, 'state'>, string> = {
  initial: '<<start>>',
  final: '<<end>>',
};

/**
 * The diagram as PlantUML text between `@startuml` and `@enduml`, with the name as title. States are
 * named `s0`, `s1`, … in the text and labelled with their names. A state that others lie in is a
 * block around them. Initial and final states are states of their own with `<<start>>` or `<<end>>`,
 * not `[*]`, so that a transition can lead to or from one across the border of a block.
 *
 * PlantUML cannot show the following, which is written as a comment:
 *
 * - the description of the diagram
 * - the directions `bottom-top` and `right-left`; the layout goes down or to the right instead
 * - the name, description and activities of an initial or final state
 * - a `parent` that names no state of the type `state`, or that leads in a circle back to the state
 *   itself; the state lies outside every block
 * - a transition whose `from` or `to` names no state, which would otherwise invent one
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

  const block = (parent: string | undefined, indent: string): string[] =>
    (children.get(parent) ?? []).flatMap((state) => {
      const alias = aliases.get(state.id)!;
      const own: string[] = [];
      if (state.parent !== undefined && parent === undefined) {
        own.push(`${indent}${comment(`parent of ${alias} not shown: ${state.parent}`)}`);
      }
      const texts = stateTexts(state);
      if (state.type !== 'state') {
        const hidden = [...(state.name ? [state.name] : []), ...texts];
        if (hidden.length > 0) {
          own.push(`${indent}${comment(`text of ${alias}: ${hidden.join('; ')}`)}`);
        }
        return [...own, `${indent}state ${alias} ${PSEUDOSTATES[state.type]}`];
      }
      const head = `${indent}state "${text(state.name ?? state.id)}" as ${alias}`;
      const inside = block(state.id, `${indent}  `);
      own.push(...(inside.length === 0 ? [head] : [`${head} {`, ...inside, `${indent}}`]));
      return [...own, ...texts.map((line) => `${indent}${alias} : ${text(line)}`)];
    });
  lines.push(...block(undefined, ''));

  // After all states, so that none is made anew within a block by a transition that names it.
  for (const transition of transitions) {
    const from = aliases.get(transition.from);
    const to = aliases.get(transition.to);
    const label = transitionLabel(transition, text);
    if (!from || !to) {
      const ends = `from ${transition.from} to ${transition.to}`;
      const shown = transitionLabel(transition, (value) => value);
      lines.push(comment(`transition ${ends}${shown && ` with ${shown}`}: unknown state`));
      continue;
    }
    lines.push(`${from} --> ${to}${label && ` : ${label}`}`);
  }
  return frame(diagram.name, lines);
}
