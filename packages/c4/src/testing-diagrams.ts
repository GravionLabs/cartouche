// C4 diagrams for the property-based specs.

import { DIRECTIONS, NODE_COLORS, type NodeColor, SPACINGS } from '@gravionlabs/cartouche-format';
import * as fc from 'fast-check';
import {
  C4_DIAGRAM_KIND,
  C4_DIAGRAM_VERSION,
  C4_ELEMENT_TYPES,
  type C4Diagram,
  type C4Element,
} from './model';
import {
  nonEmpty,
  record,
  reference,
  uniquely,
} from '@gravionlabs/cartouche-format/testing/arbitraries';

const color: fc.Arbitrary<NodeColor> = fc.oneof(
  fc.constantFrom(...NODE_COLORS),
  fc.stringMatching(/^#[0-9a-fA-F]{6}$/).map((value) => value as NodeColor),
);
const coordinate = fc.oneof(fc.integer({ min: -2000, max: 2000 }), fc.maxSafeInteger());
const point = record({ x: coordinate, y: coordinate }, ['x', 'y']);

const elementValue = record(
  {
    id: nonEmpty,
    type: fc.constantFrom(...C4_ELEMENT_TYPES),
    name: nonEmpty,
    external: fc.constant(true),
    technology: nonEmpty,
    shape: fc.constantFrom('database' as const, 'queue' as const),
    description: nonEmpty,
    color,
    position: point,
  },
  ['id', 'type', 'name'],
);

/** Elements with unique ids, some of them in others, in the normal form of the reader. */
const elements: fc.Arbitrary<C4Element[]> = fc
  .array(elementValue, { maxLength: 4 })
  .chain((generated) => {
    const id = uniquely();
    const named = generated.map((e): C4Element => ({ ...e, id: id(e.id) }));
    const ids = named.map((e) => e.id);
    return fc
      .tuple(...named.map(() => fc.option(reference(ids), { nil: undefined })))
      .map((parents) => {
        const holding = new Set(parents);
        return named.map((e, i): C4Element => {
          const { position, technology, shape, ...rest } = e;
          const container = e.type === 'container';
          const placed = !(e.type === 'boundary' && holding.has(e.id));
          const parent = parents[i];
          return {
            ...rest,
            ...(technology !== undefined && container ? { technology } : {}),
            ...(shape !== undefined && container ? { shape } : {}),
            ...(position && placed ? { position } : {}),
            ...(parent === undefined ? {} : { parent }),
          };
        });
      });
  });

/** Any C4 diagram in the normal form of the reader. */
export const diagrams: fc.Arbitrary<C4Diagram> = elements.chain((generated) => {
  const ids = generated.map((e) => e.id);
  const relation = record(
    {
      id: nonEmpty,
      from: reference(ids),
      to: reference(ids),
      text: nonEmpty,
      technology: nonEmpty,
    },
    ['id', 'from', 'to'],
  );
  return fc.array(relation, { maxLength: 3 }).chain((relations) => {
    const next = uniquely();
    ids.forEach(next);
    return record(
      {
        kind: fc.constant(C4_DIAGRAM_KIND),
        version: fc.constant(C4_DIAGRAM_VERSION),
        name: nonEmpty,
        description: nonEmpty,
        direction: fc.constantFrom(...DIRECTIONS),
        spacing: fc.constantFrom(...SPACINGS),
        elements: fc.constant(generated),
        relations: fc.constant(relations.map((r) => ({ ...r, id: next(r.id) }))),
      },
      ['kind', 'version', 'name', 'elements', 'relations'],
    );
  });
});
