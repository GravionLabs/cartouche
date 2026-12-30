import { DIRECTIONS, SPACINGS, readAnnotations } from '@gravionlabs/cartouche-format';
import {
  color,
  compact,
  element,
  fail,
  idReader,
  list,
  oneOf,
  optional,
  point,
  readDocument,
  required,
} from '../read';
import { FIELDS } from './fields';
import {
  STATE_DIAGRAM_KIND,
  STATE_DIAGRAM_VERSION,
  STATE_TYPES,
  type State,
  type StateDiagram,
  type Transition,
} from './model';

/**
 * A state diagram from its text, all or nothing (ADR 0002, rule 12). What `parent`, `from` and `to`
 * name is not checked here: a diagram with a dangling reference can be opened and repaired.
 *
 * @throws DiagramFormatError with the path of the value in the document
 */
export function parseStateDiagram(text: string): StateDiagram {
  const file = readDocument(
    text,
    STATE_DIAGRAM_KIND,
    STATE_DIAGRAM_VERSION,
    'state diagram',
    FIELDS.diagram,
  );
  const id = idReader();

  const diagram = compact<StateDiagram>({
    kind: STATE_DIAGRAM_KIND,
    version: STATE_DIAGRAM_VERSION,
    name: required(file['name'], ['name']),
    description: optional(file['description'], ['description']),
    direction: oneOf(file['direction'], DIRECTIONS, ['direction']),
    spacing: oneOf(file['spacing'], SPACINGS, ['spacing']),
    states: list(file['states'], ['states'], (item, at): State => {
      const record = element(item, FIELDS.state, at);
      const stateId = id(record, at);
      const type = oneOf(record['type'], STATE_TYPES, [...at, 'type']) ?? 'state';
      return compact<State>({
        id: stateId,
        type,
        name: (type === 'state' ? required : optional)(record['name'], [...at, 'name']),
        description: optional(record['description'], [...at, 'description']),
        color: color(record['color'], [...at, 'color']),
        position: point(record['position'], [...at, 'position']),
        parent: optional(record['parent'], [...at, 'parent']),
        entry: optional(record['entry'], [...at, 'entry']),
        do: optional(record['do'], [...at, 'do']),
        exit: optional(record['exit'], [...at, 'exit']),
      });
    }),
    transitions: list(file['transitions'], ['transitions'], (item, at): Transition => {
      const record = element(item, FIELDS.transition, at);
      return compact<Transition>({
        id: id(record, at),
        from: required(record['from'], [...at, 'from']),
        to: required(record['to'], [...at, 'to']),
        trigger: optional(record['trigger'], [...at, 'trigger']),
        guard: optional(record['guard'], [...at, 'guard']),
        action: optional(record['action'], [...at, 'action']),
      });
    }),
    annotations: readAnnotations(file['annotations'], id),
  });

  // Only now are all states known that others lie in.
  const parents = new Set(diagram.states.map(({ parent }) => parent));
  const placed = diagram.states.findIndex((s) => s.position && parents.has(s.id));
  if (placed >= 0) {
    fail(['states', placed, 'position'], 'must not be set: other states lie in this one');
  }
  return diagram;
}
