import { DIRECTIONS, readAnnotations, SPACINGS } from '@gravionlabs/cartouche-format';
import {
  color,
  compact,
  element,
  fail,
  flag,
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
  C4_DIAGRAM_KIND,
  C4_DIAGRAM_VERSION,
  C4_ELEMENT_TYPES,
  C4_SHAPES,
  type C4Diagram,
  type C4Element,
  type C4Relation,
} from './model';

/**
 * A C4 diagram from its text, YAML or JSON, all or nothing (ADR 0002, rule 12). What `parent`,
 * `from` and `to` name is not checked here: such a diagram can be opened and repaired.
 *
 * @throws DiagramFormatError with the path of the value in the document
 */
export function parseC4Diagram(text: string): C4Diagram {
  const file = readDocument(
    text,
    C4_DIAGRAM_KIND,
    C4_DIAGRAM_VERSION,
    'C4 diagram',
    FIELDS.diagram,
  );
  const id = idReader();

  const diagram = compact<C4Diagram>({
    kind: C4_DIAGRAM_KIND,
    version: C4_DIAGRAM_VERSION,
    name: required(file['name'], ['name']),
    description: optional(file['description'], ['description']),
    direction: oneOf(file['direction'], DIRECTIONS, ['direction']),
    spacing: oneOf(file['spacing'], SPACINGS, ['spacing']),
    elements: list(file['elements'], ['elements'], (item, at): C4Element => {
      const record = element(item, FIELDS.element, at);
      const elementId = id(record, at);
      const type = oneOf(record['type'], C4_ELEMENT_TYPES, [...at, 'type']) ?? 'system';
      if (type !== 'container') {
        for (const field of ['technology', 'shape']) {
          if (record[field] !== undefined) {
            fail([...at, field], 'must not be set: only a container has one');
          }
        }
      }
      const shape = oneOf(record['shape'], C4_SHAPES, [...at, 'shape']);
      return compact<C4Element>({
        id: elementId,
        type,
        name: required(record['name'], [...at, 'name']),
        external: flag(record['external'], [...at, 'external']),
        technology: optional(record['technology'], [...at, 'technology']),
        shape: shape === 'application' ? undefined : shape,
        description: optional(record['description'], [...at, 'description']),
        color: color(record['color'], [...at, 'color']),
        position: point(record['position'], [...at, 'position']),
        parent: optional(record['parent'], [...at, 'parent']),
      });
    }),
    relations: list(file['relations'], ['relations'], (item, at): C4Relation => {
      const record = element(item, FIELDS.relation, at);
      return compact<C4Relation>({
        id: id(record, at),
        from: required(record['from'], [...at, 'from']),
        to: required(record['to'], [...at, 'to']),
        text: optional(record['text'], [...at, 'text']),
        technology: optional(record['technology'], [...at, 'technology']),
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
