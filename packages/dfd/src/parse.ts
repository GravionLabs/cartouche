import { DIRECTIONS, readAnnotations, SPACINGS } from '@gravionlabs/cartouche-format';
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
} from '@gravionlabs/cartouche-format/checks';
import { FIELDS } from './fields';
import {
  DATA_FLOW_DIAGRAM_KIND,
  DATA_FLOW_DIAGRAM_VERSION,
  DATA_FLOW_ELEMENT_TYPES,
  type DataFlow,
  type DataFlowDiagram,
  type DataFlowElement,
} from './model';

/**
 * A data flow diagram from its text, YAML or JSON, all or nothing (ADR 0002, rule 12). What
 * `parent`, `from` and `to` name is not checked here: such a diagram can be opened and repaired.
 *
 * @throws DiagramFormatError with the path of the value in the document
 */
export function parseDataFlowDiagram(text: string): DataFlowDiagram {
  const file = readDocument(
    text,
    DATA_FLOW_DIAGRAM_KIND,
    DATA_FLOW_DIAGRAM_VERSION,
    'data flow diagram',
    FIELDS.diagram,
  );
  const id = idReader();

  const diagram = compact<DataFlowDiagram>({
    kind: DATA_FLOW_DIAGRAM_KIND,
    version: DATA_FLOW_DIAGRAM_VERSION,
    name: required(file['name'], ['name']),
    description: optional(file['description'], ['description']),
    direction: oneOf(file['direction'], DIRECTIONS, ['direction']),
    spacing: oneOf(file['spacing'], SPACINGS, ['spacing']),
    elements: list(file['elements'], ['elements'], (item, at): DataFlowElement => {
      const record = element(item, FIELDS.element, at);
      return compact<DataFlowElement>({
        id: id(record, at),
        type: oneOf(record['type'], DATA_FLOW_ELEMENT_TYPES, [...at, 'type']) ?? 'process',
        name: required(record['name'], [...at, 'name']),
        description: optional(record['description'], [...at, 'description']),
        color: color(record['color'], [...at, 'color']),
        position: point(record['position'], [...at, 'position']),
        parent: optional(record['parent'], [...at, 'parent']),
      });
    }),
    flows: list(file['flows'], ['flows'], (item, at): DataFlow => {
      const record = element(item, FIELDS.flow, at);
      return compact<DataFlow>({
        id: id(record, at),
        from: required(record['from'], [...at, 'from']),
        to: required(record['to'], [...at, 'to']),
        text: optional(record['text'], [...at, 'text']),
        protocol: optional(record['protocol'], [...at, 'protocol']),
      });
    }),
    annotations: readAnnotations(file['annotations'], id),
  });

  // Only now are all elements known that others lie in.
  const parents = new Set(diagram.elements.map(({ parent }) => parent));
  const placed = diagram.elements.findIndex(
    (e) => e.type === 'boundary' && e.position && parents.has(e.id),
  );
  if (placed >= 0) {
    fail(['elements', placed, 'position'], 'must not be set: other elements lie in this boundary');
  }
  return diagram;
}
