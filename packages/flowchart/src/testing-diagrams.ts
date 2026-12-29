// Flowcharts for the property-based specs.

import { DIRECTIONS, NODE_COLORS, type NodeColor, SPACINGS } from '@gravionlabs/cartouche-format';
import * as fc from 'fast-check';
import {
  FLOWCHART_ARROWS,
  FLOWCHART_KIND,
  FLOWCHART_LINE_STYLES,
  FLOWCHART_NODE_TYPES,
  FLOWCHART_VERSION,
  type Flowchart,
  type FlowchartNode,
} from './model';
import { nonEmpty, record, reference, uniquely } from './testing-arbitraries';

const color: fc.Arbitrary<NodeColor> = fc.oneof(
  fc.constantFrom(...NODE_COLORS),
  fc.stringMatching(/^#[0-9a-fA-F]{6}$/).map((value) => value as NodeColor),
);
const coordinate = fc.oneof(fc.integer({ min: -2000, max: 2000 }), fc.maxSafeInteger());
const point = record({ x: coordinate, y: coordinate }, ['x', 'y']);

const nodeValue = record(
  {
    id: nonEmpty,
    type: fc.constantFrom(...FLOWCHART_NODE_TYPES),
    shape: fc.constantFrom(
      'decision' as const,
      'terminator' as const,
      'input-output' as const,
      'database' as const,
      'subprocess' as const,
      'circle' as const,
    ),
    text: nonEmpty,
    color,
    position: point,
  },
  ['id', 'type', 'text'],
);

/** Nodes with unique ids, some of them in others, in the normal form of the reader. */
const nodes: fc.Arbitrary<FlowchartNode[]> = fc
  .array(nodeValue, { maxLength: 4 })
  .chain((generated) => {
    const id = uniquely();
    const named = generated.map((node): FlowchartNode => ({ ...node, id: id(node.id) }));
    const ids = named.map((node) => node.id);
    return fc
      .tuple(...named.map(() => fc.option(reference(ids), { nil: undefined })))
      .map((parents) => {
        const holding = new Set(parents);
        return named.map((node, i): FlowchartNode => {
          const { position, shape, ...rest } = node;
          const group = node.type === 'group';
          const parent = parents[i];
          return {
            ...rest,
            ...(shape !== undefined && !group ? { shape } : {}),
            ...(position && !(group && holding.has(node.id)) ? { position } : {}),
            ...(parent === undefined ? {} : { parent }),
          };
        });
      });
  });

/** Any flowchart in the normal form of the reader. */
export const flowcharts: fc.Arbitrary<Flowchart> = nodes.chain((generated) => {
  const ids = generated.map((node) => node.id);
  const line = record(
    {
      id: nonEmpty,
      from: reference(ids),
      to: reference(ids),
      text: nonEmpty,
      style: fc.constantFrom(...FLOWCHART_LINE_STYLES),
      arrow: fc.constantFrom(...FLOWCHART_ARROWS),
    },
    ['id', 'from', 'to'],
  );
  return fc.array(line, { maxLength: 3 }).chain((lines) => {
    const next = uniquely();
    ids.forEach(next);
    return record(
      {
        kind: fc.constant(FLOWCHART_KIND),
        version: fc.constant(FLOWCHART_VERSION),
        name: nonEmpty,
        description: nonEmpty,
        direction: fc.constantFrom(...DIRECTIONS),
        spacing: fc.constantFrom(...SPACINGS),
        nodes: fc.constant(generated),
        lines: fc.constant(lines.map((l) => ({ ...l, id: next(l.id) }))),
      },
      ['kind', 'version', 'name', 'nodes', 'lines'],
    );
  });
});
