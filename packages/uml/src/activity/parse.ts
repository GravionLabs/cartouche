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
  ACTIVITY_DIAGRAM_KIND,
  ACTIVITY_DIAGRAM_VERSION,
  ACTIVITY_NODE_TYPES,
  type ActivityDiagram,
  type ActivityFlow,
  type ActivityLane,
  type ActivityNode,
  mayHaveName,
} from './model';

/**
 * An activity diagram from its text, all or nothing (ADR 0002, rule 12). What `from`, `to` and `lane`
 * name is not checked here: a diagram with a dangling reference can be opened and repaired.
 *
 * @throws DiagramFormatError with the path of the value in the document
 */
export function parseActivityDiagram(text: string): ActivityDiagram {
  const file = readDocument(
    text,
    ACTIVITY_DIAGRAM_KIND,
    ACTIVITY_DIAGRAM_VERSION,
    'activity diagram',
    FIELDS.diagram,
  );
  const id = idReader();
  const lanes = list(file['lanes'], ['lanes'], (item, at): ActivityLane => {
    const record = element(item, FIELDS.lane, at);
    return { id: id(record, at), name: required(record['name'], [...at, 'name']) };
  });

  return compact<ActivityDiagram>({
    kind: ACTIVITY_DIAGRAM_KIND,
    version: ACTIVITY_DIAGRAM_VERSION,
    name: required(file['name'], ['name']),
    description: optional(file['description'], ['description']),
    direction: oneOf(file['direction'], DIRECTIONS, ['direction']),
    spacing: oneOf(file['spacing'], SPACINGS, ['spacing']),
    lanes: lanes.length > 0 ? lanes : undefined,
    nodes: list(file['nodes'], ['nodes'], (item, at): ActivityNode => {
      const record = element(item, FIELDS.node, at);
      const nodeId = id(record, at);
      const type = oneOf(record['type'], ACTIVITY_NODE_TYPES, [...at, 'type']) ?? 'action';
      // Also an empty one: the field has no meaning there.
      if (!mayHaveName(type) && record['name'] !== undefined) {
        fail([...at, 'name'], `must not be set: a node of the type ${type} has no name`);
      }
      return compact<ActivityNode>({
        id: nodeId,
        type,
        name: (type === 'action' ? required : optional)(record['name'], [...at, 'name']),
        description: optional(record['description'], [...at, 'description']),
        color: color(record['color'], [...at, 'color']),
        position: point(record['position'], [...at, 'position']),
        lane: optional(record['lane'], [...at, 'lane']),
      });
    }),
    flows: list(file['flows'], ['flows'], (item, at): ActivityFlow => {
      const record = element(item, FIELDS.flow, at);
      return compact<ActivityFlow>({
        id: id(record, at),
        from: required(record['from'], [...at, 'from']),
        to: required(record['to'], [...at, 'to']),
        guard: optional(record['guard'], [...at, 'guard']),
      });
    }),
    annotations: readAnnotations(file['annotations'], id),
  });
}
