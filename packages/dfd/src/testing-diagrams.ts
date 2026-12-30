// Data flow diagrams for the property-based spec.

import { DIRECTIONS, NODE_COLORS, type NodeColor, SPACINGS } from '@gravionlabs/cartouche-format';
import {
  nonEmpty,
  record,
  reference,
  uniquely,
} from '@gravionlabs/cartouche-format/testing/arbitraries';
import * as fc from 'fast-check';
import {
  DATA_FLOW_DIAGRAM_KIND,
  DATA_FLOW_DIAGRAM_VERSION,
  DATA_FLOW_ELEMENT_TYPES,
  type DataFlowDiagram,
  type DataFlowElement,
} from './model';

const color: fc.Arbitrary<NodeColor> = fc.oneof(
  fc.constantFrom(...NODE_COLORS),
  fc.stringMatching(/^#[0-9a-fA-F]{6}$/).map((value) => value as NodeColor),
);
const coordinate = fc.oneof(fc.integer({ min: -2000, max: 2000 }), fc.maxSafeInteger());

const elementValue = record(
  {
    id: nonEmpty,
    type: fc.constantFrom(...DATA_FLOW_ELEMENT_TYPES),
    name: nonEmpty,
    description: nonEmpty,
    color,
    position: record({ x: coordinate, y: coordinate }, ['x', 'y']),
  },
  ['id', 'type', 'name'],
);

/** Elements with unique ids, some of them in others, in the normal form of the reader. */
const elements: fc.Arbitrary<DataFlowElement[]> = fc
  .array(elementValue, { maxLength: 4 })
  .chain((generated) => {
    const id = uniquely();
    const named = generated.map((e): DataFlowElement => ({ ...e, id: id(e.id) }));
    const ids = named.map((e) => e.id);
    return fc
      .tuple(...named.map(() => fc.option(reference(ids), { nil: undefined })))
      .map((parents) => {
        const holding = new Set(parents);
        return named.map(({ position, ...rest }, i): DataFlowElement => {
          const placed = !(rest.type === 'boundary' && holding.has(rest.id));
          const parent = parents[i];
          return {
            ...rest,
            ...(position && placed ? { position } : {}),
            ...(parent === undefined ? {} : { parent }),
          };
        });
      });
  });

/** Any data flow diagram in the normal form of the reader. */
export const diagrams: fc.Arbitrary<DataFlowDiagram> = elements.chain((generated) => {
  const ids = generated.map((e) => e.id);
  const flow = record(
    {
      id: nonEmpty,
      from: reference(ids),
      to: reference(ids),
      text: nonEmpty,
      protocol: nonEmpty,
    },
    ['id', 'from', 'to'],
  );
  return fc.array(flow, { maxLength: 3 }).chain((flows) => {
    const next = uniquely();
    ids.forEach(next);
    return record(
      {
        kind: fc.constant(DATA_FLOW_DIAGRAM_KIND),
        version: fc.constant(DATA_FLOW_DIAGRAM_VERSION),
        name: nonEmpty,
        description: nonEmpty,
        direction: fc.constantFrom(...DIRECTIONS),
        spacing: fc.constantFrom(...SPACINGS),
        elements: fc.constant(generated),
        flows: fc.constant(flows.map((f) => ({ ...f, id: next(f.id) }))),
      },
      ['kind', 'version', 'name', 'elements', 'flows'],
    );
  });
});
