import { DIRECTIONS, NODE_COLORS, type NodeColor, SPACINGS } from '@gravionlabs/cartouche-format';
import {
  CARDINALITIES,
  ER_DIAGRAM_KIND,
  ER_DIAGRAM_VERSION,
  type ErDiagram,
  erDiagramKind,
} from '@gravionlabs/cartouche-er';
import * as fc from 'fast-check';
import { describe } from 'vitest';
import { FIELDS } from './fields';
import {
  itRefusesBadInput,
  itRoundTrips,
  nonEmpty,
  record,
  reference,
  text,
  uniquely,
} from './testing-arbitraries';

const color: fc.Arbitrary<NodeColor> = fc.oneof(
  fc.constantFrom(...NODE_COLORS),
  fc.stringMatching(/^#[0-9a-fA-F]{6}$/).map((value) => value as NodeColor),
);
const coordinate = fc.oneof(fc.integer({ min: -2000, max: 2000 }), fc.maxSafeInteger());
const point = record({ x: coordinate, y: coordinate }, ['x', 'y']);
const set = fc.constant(true);
const cardinality = fc.constantFrom(...CARDINALITIES);

const attribute = record(
  { name: nonEmpty, type: text, key: set, foreign: set, unique: set, optional: set },
  ['name', 'type'],
);

const entity = record(
  {
    id: nonEmpty,
    name: nonEmpty,
    description: nonEmpty,
    attributes: fc.array(attribute, { maxLength: 3 }),
    color,
    position: point,
  },
  ['id', 'name', 'attributes'],
);

const relationship = (entities: readonly string[]) =>
  record(
    {
      id: nonEmpty,
      from: reference(entities),
      to: reference(entities),
      label: nonEmpty,
      identifying: set,
      cardinality: record({ from: cardinality, to: cardinality }, ['from', 'to']),
    },
    ['id', 'from', 'to', 'cardinality'],
  );

/** The items with ids that `id` has not given out before. */
const withIds = <T extends { id: string }>(items: T[], id: (id: string) => string): T[] =>
  items.map((item) => ({ ...item, id: id(item.id) }));

/** Any entity-relationship diagram in the normal form of the reader. */
const diagrams: fc.Arbitrary<ErDiagram> = fc.array(entity, { maxLength: 3 }).chain((generated) => {
  const id = uniquely();
  const entities = withIds(generated, id);
  return fc
    .array(relationship(entities.map((e) => e.id)), { maxLength: 3 })
    .chain((relationships) => {
      const next = uniquely();
      entities.forEach((e) => next(e.id));
      return record(
        {
          kind: fc.constant(ER_DIAGRAM_KIND),
          version: fc.constant(ER_DIAGRAM_VERSION),
          name: nonEmpty,
          description: nonEmpty,
          direction: fc.constantFrom(...DIRECTIONS),
          spacing: fc.constantFrom(...SPACINGS),
          entities: fc.constant(entities),
          relationships: fc.constant(withIds(relationships, next)),
        },
        ['kind', 'version', 'name', 'entities', 'relationships'],
      );
    });
});

const parse = (input: string) => erDiagramKind.parse(input).model;
const serialize = (model: ErDiagram) => erDiagramKind.serialize(model);

describe('entity-relationship diagram file, property-based', () => {
  itRoundTrips(diagrams, parse, serialize);
  itRefusesBadInput(
    diagrams,
    parse,
    serialize,
    { kind: ER_DIAGRAM_KIND, version: ER_DIAGRAM_VERSION, name: 'A' },
    [...new Set(Object.values(FIELDS).flat())],
  );
});
