// Deployment diagrams for the property-based specs.

import { DIRECTIONS, NODE_COLORS, type NodeColor, SPACINGS } from '@gravionlabs/cartouche-format';
import * as fc from 'fast-check';
import { annotations, nonEmpty, record, reference, uniquely } from '../testing-arbitraries';
import {
  DEPLOYMENT_DIAGRAM_KIND,
  DEPLOYMENT_DIAGRAM_VERSION,
  DEPLOYMENT_ELEMENT_TYPES,
  DEPLOYMENT_RELATION_KINDS,
  type DeploymentDiagram,
  type DeploymentElement,
} from './model';

const color: fc.Arbitrary<NodeColor> = fc.oneof(
  fc.constantFrom(...NODE_COLORS),
  fc.stringMatching(/^#[0-9a-fA-F]{6}$/).map((value) => value as NodeColor),
);
const coordinate = fc.oneof(fc.integer({ min: -2000, max: 2000 }), fc.maxSafeInteger());
const point = record({ x: coordinate, y: coordinate }, ['x', 'y']);

const elementValue = record(
  {
    id: nonEmpty,
    type: fc.constantFrom(...DEPLOYMENT_ELEMENT_TYPES),
    name: nonEmpty,
    stereotype: nonEmpty,
    description: nonEmpty,
    color,
    position: point,
  },
  ['id', 'type', 'name'],
);

/** Elements with unique ids, some of them in others; those that others lie in without position. */
const elements: fc.Arbitrary<DeploymentElement[]> = fc
  .array(elementValue, { maxLength: 4 })
  .chain((generated) => {
    const id = uniquely();
    const named = generated.map((e): DeploymentElement => ({ ...e, id: id(e.id) }));
    const ids = named.map((e) => e.id);
    return fc
      .tuple(...named.map(() => fc.option(reference(ids), { nil: undefined })))
      .map((parents) => {
        const holding = new Set(parents);
        return named.map((e, i): DeploymentElement => {
          const { position, stereotype, ...rest } = e;
          const parent = parents[i];
          return {
            ...rest,
            ...(stereotype !== undefined && e.type === 'node' ? { stereotype } : {}),
            ...(position && !holding.has(e.id) ? { position } : {}),
            ...(parent === undefined ? {} : { parent }),
          };
        });
      });
  });

/** Any deployment diagram in the normal form of the reader. */
export const diagrams: fc.Arbitrary<DeploymentDiagram> = elements.chain((generated) => {
  const ids = generated.map((e) => e.id);
  const relation = record(
    {
      id: nonEmpty,
      kind: fc.constantFrom(...DEPLOYMENT_RELATION_KINDS),
      from: reference(ids),
      to: reference(ids),
      label: nonEmpty,
    },
    ['id', 'kind', 'from', 'to'],
  );
  return fc.array(relation, { maxLength: 3 }).chain((generatedRelations) => {
    const next = uniquely();
    ids.forEach(next);
    const relations = generatedRelations.map((r) => ({ ...r, id: next(r.id) }));
    return record(
      {
        kind: fc.constant(DEPLOYMENT_DIAGRAM_KIND),
        version: fc.constant(DEPLOYMENT_DIAGRAM_VERSION),
        name: nonEmpty,
        description: nonEmpty,
        direction: fc.constantFrom(...DIRECTIONS),
        spacing: fc.constantFrom(...SPACINGS),
        elements: fc.constant(generated),
        relations: fc.constant(relations),
        annotations: annotations([...ids, ...relations.map((r) => r.id)]),
      },
      ['kind', 'version', 'name', 'elements', 'relations'],
    );
  });
});
