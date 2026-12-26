// Activity diagrams for the property-based specs.

import { DIRECTIONS, NODE_COLORS, type NodeColor, SPACINGS } from '@gravionlabs/cartouche-format';
import * as fc from 'fast-check';
import { nonEmpty, record, reference, uniquely } from '../testing-arbitraries';
import {
  ACTIVITY_DIAGRAM_KIND,
  ACTIVITY_DIAGRAM_VERSION,
  ACTIVITY_NODE_TYPES,
  type ActivityDiagram,
  type ActivityLane,
  type ActivityNode,
  mayHaveName,
} from './model';

const color: fc.Arbitrary<NodeColor> = fc.oneof(
  fc.constantFrom(...NODE_COLORS),
  fc.stringMatching(/^#[0-9a-fA-F]{6}$/).map((value) => value as NodeColor),
);
const coordinate = fc.oneof(fc.integer({ min: -2000, max: 2000 }), fc.maxSafeInteger());
const point = record({ x: coordinate, y: coordinate }, ['x', 'y']);

const nodeValue = record(
  {
    id: nonEmpty,
    type: fc.constantFrom(...ACTIVITY_NODE_TYPES),
    name: nonEmpty,
    description: nonEmpty,
    color,
    position: point,
  },
  ['id', 'type'],
);

/** Nodes with unique ids, each with a name as its type allows. */
const nodes: fc.Arbitrary<ActivityNode[]> = fc
  .tuple(fc.array(nodeValue, { maxLength: 4 }), fc.array(nonEmpty, { minLength: 4, maxLength: 4 }))
  .map(([generated, names]) => {
    const id = uniquely();
    return generated.map((node, i): ActivityNode => {
      const { name, ...rest } = node;
      const own = node.type === 'action' ? (name ?? names[i]) : name;
      return {
        ...rest,
        id: id(node.id),
        ...(mayHaveName(node.type) && own !== undefined ? { name: own } : {}),
      };
    });
  });

/** At least one lane, or none: an empty list is read as absent. */
const lanes: fc.Arbitrary<ActivityLane[] | undefined> = fc.option(
  fc.array(record({ id: nonEmpty, name: nonEmpty }, ['id', 'name']), {
    minLength: 1,
    maxLength: 3,
  }),
  { nil: undefined },
);

/** Any activity diagram in the normal form of the reader. */
export const diagrams: fc.Arbitrary<ActivityDiagram> = fc
  .tuple(nodes, lanes)
  .chain(([free, generatedLanes]) => {
    // Lane ids are unique among the node ids too.
    const laneId = uniquely();
    for (const node of free) laneId(node.id);
    const own = generatedLanes?.map((lane) => ({ ...lane, id: laneId(lane.id) }));
    const lane = fc.option(reference((own ?? []).map(({ id }) => id)), { nil: undefined });
    return fc
      .tuple(...free.map(() => lane))
      .map((of) => free.map((node, i): ActivityNode => (of[i] ? { ...node, lane: of[i] } : node)))
      .chain((generated) => diagramOf(generated, own));
  });

function diagramOf(
  generated: ActivityNode[],
  own: ActivityLane[] | undefined,
): fc.Arbitrary<ActivityDiagram> {
  const ids = generated.map((node) => node.id);
  const flow = record({ id: nonEmpty, from: reference(ids), to: reference(ids), guard: nonEmpty }, [
    'id',
    'from',
    'to',
  ]);
  return record(
    {
      kind: fc.constant(ACTIVITY_DIAGRAM_KIND),
      version: fc.constant(ACTIVITY_DIAGRAM_VERSION),
      name: nonEmpty,
      description: nonEmpty,
      direction: fc.constantFrom(...DIRECTIONS),
      spacing: fc.constantFrom(...SPACINGS),
      ...(own ? { lanes: fc.constant(own) } : {}),
      nodes: fc.constant(generated),
      flows: fc.array(flow, { maxLength: 5 }).map((flows) => {
        const id = uniquely();
        for (const used of [...ids, ...(own ?? []).map((lane) => lane.id)]) id(used);
        return flows.map((item) => ({ ...item, id: id(item.id) }));
      }),
    },
    ['kind', 'version', 'name', ...(own ? (['lanes'] as const) : []), 'nodes', 'flows'],
  ) as fc.Arbitrary<ActivityDiagram>;
}
