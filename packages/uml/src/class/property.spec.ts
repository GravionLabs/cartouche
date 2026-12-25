import { DIRECTIONS, NODE_COLORS, type NodeColor, SPACINGS } from '@gravionlabs/cartouche-format';
import {
  CLASS_DIAGRAM_KIND,
  CLASS_DIAGRAM_VERSION,
  type ClassDiagram,
  NAVIGABILITIES,
  RELATION_KINDS,
  VISIBILITIES,
  classDiagramKind,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe } from 'vitest';
import {
  itRefusesBadInput,
  itRoundTrips,
  nonEmpty,
  record,
  reference,
  text,
  uniquely,
} from '../testing-arbitraries';
import { FIELDS } from './fields';

const color: fc.Arbitrary<NodeColor> = fc.oneof(
  fc.constantFrom(...NODE_COLORS),
  fc.stringMatching(/^#[0-9a-fA-F]{6}$/).map((value) => value as NodeColor),
);
const coordinate = fc.oneof(fc.integer({ min: -2000, max: 2000 }), fc.maxSafeInteger());
const point = record({ x: coordinate, y: coordinate }, ['x', 'y']);
const extent = fc.oneof(fc.integer({ min: 0, max: 2000 }), fc.maxSafeNat());
const size = record({ width: extent, height: extent }, ['width', 'height']);
const visibility = fc.constantFrom(...VISIBILITIES);
const list = <T>(item: fc.Arbitrary<T>, maxLength = 3) => fc.array(item, { maxLength });

const packageValue = record(
  {
    id: nonEmpty,
    name: nonEmpty,
    layer: nonEmpty,
    description: nonEmpty,
    position: point,
    size,
  },
  ['id', 'name'],
);

const classValue = (packages: readonly string[]) =>
  record(
    {
      id: nonEmpty,
      name: nonEmpty,
      package: reference(packages),
      stereotype: nonEmpty,
      abstract: fc.constant(true),
      values: fc.array(nonEmpty, { minLength: 1, maxLength: 3 }),
      attributes: list(
        record({ visibility, static: fc.constant(true), name: nonEmpty, type: text }, [
          'visibility',
          'name',
          'type',
        ]),
      ),
      methods: list(
        record(
          {
            visibility,
            static: fc.constant(true),
            abstract: fc.constant(true),
            name: nonEmpty,
            params: text,
            returns: text,
          },
          ['visibility', 'name', 'params', 'returns'],
        ),
      ),
      notes: fc.array(nonEmpty, { minLength: 1, maxLength: 3 }),
      color,
      position: point,
    },
    ['id', 'name', 'attributes', 'methods'],
  );

const relation = (classes: readonly string[]) =>
  record(
    {
      id: nonEmpty,
      kind: fc.constantFrom(...RELATION_KINDS),
      from: reference(classes),
      to: reference(classes),
      navigable: fc.constantFrom(...NAVIGABILITIES),
      label: nonEmpty,
      multiplicity: record({ from: nonEmpty, to: nonEmpty }, []).filter(
        (ends) => Object.keys(ends).length > 0,
      ),
    },
    ['id', 'kind', 'from', 'to'],
  );

/** The items with ids that `id` has not given out before. */
const withIds = <T extends { id: string }>(items: T[], id: (id: string) => string): T[] =>
  items.map((item) => ({ ...item, id: id(item.id) }));

/** Any class diagram in the normal form of the reader. */
const diagrams: fc.Arbitrary<ClassDiagram> = list(packageValue).chain((generated) => {
  const packages = withIds(generated, uniquely());
  return list(classValue(packages.map((p) => p.id))).chain((unnamed) => {
    const id = uniquely();
    packages.forEach((p) => id(p.id));
    const classes = withIds(unnamed, id);
    return list(relation(classes.map((c) => c.id))).chain((relations) => {
      const next = uniquely();
      [...packages, ...classes].forEach((element) => next(element.id));
      return record(
        {
          kind: fc.constant(CLASS_DIAGRAM_KIND),
          version: fc.constant(CLASS_DIAGRAM_VERSION),
          name: nonEmpty,
          description: nonEmpty,
          direction: fc.constantFrom(...DIRECTIONS),
          spacing: fc.constantFrom(...SPACINGS),
          packages: fc.constant(packages),
          classes: fc.constant(classes),
          relations: fc.constant(withIds(relations, next)),
        },
        ['kind', 'version', 'name', 'packages', 'classes', 'relations'],
      );
    });
  });
});

const parse = (input: string) => classDiagramKind.parse(input).model;
const serialize = (model: ClassDiagram) => classDiagramKind.serialize(model);

describe('class diagram file, property-based', () => {
  itRoundTrips(diagrams, parse, serialize);
  itRefusesBadInput(
    diagrams,
    parse,
    serialize,
    { kind: CLASS_DIAGRAM_KIND, version: CLASS_DIAGRAM_VERSION, name: 'A' },
    [...new Set(Object.values(FIELDS).flat())],
  );
});
