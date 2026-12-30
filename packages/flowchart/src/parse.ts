import { DIRECTIONS, readAnnotations, SPACINGS } from '@gravionlabs/cartouche-format';
import { FIELDS } from './fields';
import {
  FLOWCHART_ARROWS,
  FLOWCHART_KIND,
  FLOWCHART_LINE_STYLES,
  FLOWCHART_NODE_TYPES,
  FLOWCHART_SHAPES,
  FLOWCHART_VERSION,
  type Flowchart,
  type FlowchartLine,
  type FlowchartNode,
} from './model';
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
} from './read';

/**
 * A flowchart from its text, YAML or JSON, all or nothing (ADR 0002, rule 12). What `parent`, `from`
 * and `to` name is not checked here: such a diagram can be opened and repaired.
 *
 * @throws DiagramFormatError with the path of the value in the document
 */
export function parseFlowchart(text: string): Flowchart {
  const file = readDocument(text, FLOWCHART_KIND, FLOWCHART_VERSION, 'flowchart', FIELDS.diagram);
  const id = idReader();

  const flowchart = compact<Flowchart>({
    kind: FLOWCHART_KIND,
    version: FLOWCHART_VERSION,
    name: required(file['name'], ['name']),
    description: optional(file['description'], ['description']),
    direction: oneOf(file['direction'], DIRECTIONS, ['direction']),
    spacing: oneOf(file['spacing'], SPACINGS, ['spacing']),
    nodes: list(file['nodes'], ['nodes'], (item, at): FlowchartNode => {
      const record = element(item, FIELDS.node, at);
      const nodeId = id(record, at);
      const type = oneOf(record['type'], FLOWCHART_NODE_TYPES, [...at, 'type']) ?? 'node';
      if (type === 'group' && record['shape'] !== undefined) {
        fail([...at, 'shape'], 'must not be set: a group has none');
      }
      const shape = oneOf(record['shape'], FLOWCHART_SHAPES, [...at, 'shape']);
      return compact<FlowchartNode>({
        id: nodeId,
        type,
        shape: shape === 'process' ? undefined : shape,
        text: required(record['text'], [...at, 'text']),
        color: color(record['color'], [...at, 'color']),
        position: point(record['position'], [...at, 'position']),
        parent: optional(record['parent'], [...at, 'parent']),
      });
    }),
    lines: list(file['lines'], ['lines'], (item, at): FlowchartLine => {
      const record = element(item, FIELDS.line, at);
      return compact<FlowchartLine>({
        id: id(record, at),
        from: required(record['from'], [...at, 'from']),
        to: required(record['to'], [...at, 'to']),
        text: optional(record['text'], [...at, 'text']),
        style: oneOf(record['style'], FLOWCHART_LINE_STYLES, [...at, 'style']),
        arrow: oneOf(record['arrow'], FLOWCHART_ARROWS, [...at, 'arrow']),
      });
    }),
    annotations: readAnnotations(file['annotations'], id),
  });

  // Only now are all nodes known that others lie in.
  const parents = new Set(flowchart.nodes.map(({ parent }) => parent));
  const placed = flowchart.nodes.findIndex(
    (node) => node.type === 'group' && node.position && parents.has(node.id),
  );
  if (placed >= 0) {
    fail(['nodes', placed, 'position'], 'must not be set: other nodes lie in this group');
  }
  return flowchart;
}
