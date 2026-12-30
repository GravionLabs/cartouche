import { DIRECTIONS, readAnnotations, SPACINGS } from '@gravionlabs/cartouche-format';
import {
  color,
  compact,
  element,
  fail,
  idReader,
  list,
  member,
  oneOf,
  optional,
  point,
  readDocument,
  required,
} from '../read';
import { FIELDS } from './fields';
import {
  DEPLOYMENT_DIAGRAM_KIND,
  DEPLOYMENT_DIAGRAM_VERSION,
  DEPLOYMENT_ELEMENT_TYPES,
  DEPLOYMENT_RELATION_KINDS,
  type DeploymentDiagram,
  type DeploymentElement,
  type DeploymentRelation,
} from './model';

/**
 * A deployment diagram from its text, all or nothing (ADR 0002, rule 12). What `parent`, `from` and
 * `to` name is not checked here: such a diagram can be opened and repaired.
 *
 * @throws DiagramFormatError with the path of the value in the document
 */
export function parseDeploymentDiagram(text: string): DeploymentDiagram {
  const file = readDocument(
    text,
    DEPLOYMENT_DIAGRAM_KIND,
    DEPLOYMENT_DIAGRAM_VERSION,
    'deployment diagram',
    FIELDS.diagram,
  );
  const id = idReader();

  const diagram = compact<DeploymentDiagram>({
    kind: DEPLOYMENT_DIAGRAM_KIND,
    version: DEPLOYMENT_DIAGRAM_VERSION,
    name: required(file['name'], ['name']),
    description: optional(file['description'], ['description']),
    direction: oneOf(file['direction'], DIRECTIONS, ['direction']),
    spacing: oneOf(file['spacing'], SPACINGS, ['spacing']),
    elements: list(file['elements'], ['elements'], (item, at): DeploymentElement => {
      const record = element(item, FIELDS.element, at);
      const elementId = id(record, at);
      const type = oneOf(record['type'], DEPLOYMENT_ELEMENT_TYPES, [...at, 'type']) ?? 'node';
      if (type !== 'node' && record['stereotype'] !== undefined) {
        fail([...at, 'stereotype'], 'must not be set: only a node has one');
      }
      return compact<DeploymentElement>({
        id: elementId,
        type,
        name: required(record['name'], [...at, 'name']),
        stereotype: optional(record['stereotype'], [...at, 'stereotype']),
        description: optional(record['description'], [...at, 'description']),
        color: color(record['color'], [...at, 'color']),
        position: point(record['position'], [...at, 'position']),
        parent: optional(record['parent'], [...at, 'parent']),
      });
    }),
    relations: list(file['relations'], ['relations'], (item, at): DeploymentRelation => {
      const record = element(item, FIELDS.relation, at);
      return compact<DeploymentRelation>({
        id: id(record, at),
        kind: member(record['kind'], DEPLOYMENT_RELATION_KINDS, [...at, 'kind']),
        from: required(record['from'], [...at, 'from']),
        to: required(record['to'], [...at, 'to']),
        label: optional(record['label'], [...at, 'label']),
      });
    }),
    annotations: readAnnotations(file['annotations'], id),
  });

  // Only now are all elements known that others lie in.
  const parents = new Set(diagram.elements.map(({ parent }) => parent));
  const placed = diagram.elements.findIndex((e) => e.position && parents.has(e.id));
  if (placed >= 0) {
    fail(['elements', placed, 'position'], 'must not be set: other elements lie in this one');
  }
  return diagram;
}
