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
  USE_CASE_DIAGRAM_KIND,
  USE_CASE_DIAGRAM_VERSION,
  USE_CASE_ELEMENT_TYPES,
  USE_CASE_RELATION_KINDS,
  type UseCaseDiagram,
  type UseCaseElement,
  type UseCaseRelation,
} from './model';
import { parentsOfUseCases } from './systems';

/**
 * A use case diagram from its text, all or nothing (ADR 0002, rule 12). What `parent`, `from` and
 * `to` name is not checked here: such a diagram can be opened and repaired.
 *
 * @throws DiagramFormatError with the path of the value in the document
 */
export function parseUseCaseDiagram(text: string): UseCaseDiagram {
  const file = readDocument(
    text,
    USE_CASE_DIAGRAM_KIND,
    USE_CASE_DIAGRAM_VERSION,
    'use case diagram',
    FIELDS.diagram,
  );
  const id = idReader();

  const diagram = compact<UseCaseDiagram>({
    kind: USE_CASE_DIAGRAM_KIND,
    version: USE_CASE_DIAGRAM_VERSION,
    name: required(file['name'], ['name']),
    description: optional(file['description'], ['description']),
    direction: oneOf(file['direction'], DIRECTIONS, ['direction']),
    spacing: oneOf(file['spacing'], SPACINGS, ['spacing']),
    elements: list(file['elements'], ['elements'], (item, at): UseCaseElement => {
      const record = element(item, FIELDS.element, at);
      const elementId = id(record, at);
      const type = oneOf(record['type'], USE_CASE_ELEMENT_TYPES, [...at, 'type']) ?? 'use-case';
      if (type !== 'actor' && record['stereotype'] !== undefined) {
        fail([...at, 'stereotype'], 'must not be set: only an actor has one');
      }
      return compact<UseCaseElement>({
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
    relations: list(file['relations'], ['relations'], (item, at): UseCaseRelation => {
      const record = element(item, FIELDS.relation, at);
      return compact<UseCaseRelation>({
        id: id(record, at),
        kind: member(record['kind'], USE_CASE_RELATION_KINDS, [...at, 'kind']),
        from: required(record['from'], [...at, 'from']),
        to: required(record['to'], [...at, 'to']),
        label: optional(record['label'], [...at, 'label']),
      });
    }),
    annotations: readAnnotations(file['annotations'], id),
  });

  // Only now are all use cases known that lie in a system.
  const parents = parentsOfUseCases(diagram.elements);
  const placed = diagram.elements.findIndex(
    (e) => e.type === 'system' && e.position && parents.has(e.id),
  );
  if (placed >= 0) {
    fail(['elements', placed, 'position'], 'must not be set: use cases lie in this system');
  }
  return diagram;
}
