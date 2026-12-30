import {
  annotationEntries,
  omitUnset,
  roundPoint,
  writeJson,
  writeYaml,
} from '@gravionlabs/cartouche-format';
import type { State, StateDiagram, Transition } from './model';

/**
 * The file of a state diagram, the same bytes for the same model (ADR 0002, rules 9 and 10). The
 * keys of each mapping are built here in the order of `FIELDS`.
 */
export function serializeStateDiagram(diagram: StateDiagram): string {
  return writeYaml(documentEntry(diagram));
}

/** The JSON copy of a state diagram, with the fields of the file (ADR 0005). */
export function serializeStateDiagramJson(diagram: StateDiagram): string {
  return writeJson(documentEntry(diagram));
}

function documentEntry(diagram: StateDiagram): object {
  const { kind, version, name, description, direction, spacing } = diagram;
  const parents = new Set(diagram.states.map(({ parent }) => parent));
  return omitUnset({
    kind,
    version,
    name,
    description,
    direction,
    spacing,
    states: diagram.states.map((state) => stateEntry(state, parents.has(state.id))),
    transitions: diagram.transitions.map(transitionEntry),
    annotations: annotationEntries(diagram),
  });
}

/** A state that others lie in is written without position, which the reader would refuse. */
function stateEntry(state: State, holdsOthers: boolean): object {
  const position = !holdsOthers && state.position ? roundPoint(state.position) : undefined;
  return omitUnset({
    id: state.id,
    type: state.type === 'state' ? undefined : state.type,
    name: state.name,
    description: state.description,
    color: state.color,
    position: position && { x: position.x, y: position.y },
    parent: state.parent,
    entry: state.entry,
    do: state.do,
    exit: state.exit,
  });
}

function transitionEntry({ id, from, to, trigger, guard, action }: Transition): object {
  return omitUnset({ id, from, to, trigger, guard, action });
}
