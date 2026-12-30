import { ANNOTATION_FIELDS } from '@gravionlabs/cartouche-format';
import {
  ACTIVITY_DIAGRAM_KIND,
  ACTIVITY_DIAGRAM_VERSION,
  ACTIVITY_NODE_TYPES,
  type ActivityDiagram,
  addActivityFlow,
  addActivityLane,
  addActivityNode,
  changeActivityFlow,
  changeActivityNode,
  moveActivityLane,
  moveActivityNode,
  parseActivityDiagram,
  removeActivityLane,
  removeActivityNode,
  renameActivityLane,
  serializeActivityDiagram,
  serializeActivityDiagramJson,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { annotated, itRefusesBadInput, itRoundTrips, nonEmpty, RUNS } from '../testing-arbitraries';
import { diagrams } from './arbitraries';
import { activityDiagramAnnotations } from './annotations';
import { FIELDS } from './fields';

const withAnnotations = annotated(diagrams, (diagram) =>
  activityDiagramAnnotations.targets(diagram),
);

describe('activity diagram file, property-based', () => {
  itRoundTrips(withAnnotations, parseActivityDiagram, serializeActivityDiagram);
  itRefusesBadInput(
    withAnnotations,
    parseActivityDiagram,
    serializeActivityDiagram,
    { kind: ACTIVITY_DIAGRAM_KIND, version: ACTIVITY_DIAGRAM_VERSION, name: 'A' },
    [...new Set([...Object.values(FIELDS), ...Object.values(ANNOTATION_FIELDS)].flat())],
  );
});

describe('activity diagram JSON, property-based', () => {
  itRoundTrips(withAnnotations, parseActivityDiagram, serializeActivityDiagramJson);
});

/** An edit with ids of the diagram, or ones it does not have. */
const edit = fc.record({
  kind: fc.constantFrom(
    'add',
    'change',
    'move',
    'remove',
    'connect',
    'reconnect',
    'addLane',
    'renameLane',
    'moveLane',
    'removeLane',
    'assign',
  ),
  a: fc.nat(6),
  b: fc.nat(6),
  type: fc.constantFrom(...ACTIVITY_NODE_TYPES),
  name: fc.option(fc.oneof(nonEmpty, fc.constant('')), { nil: undefined }),
});

function apply(
  d: ActivityDiagram,
  { kind, a, b, type, name }: typeof edit extends fc.Arbitrary<infer E> ? E : never,
): ActivityDiagram {
  const first = d.nodes[a]?.id ?? 'unknown';
  const second = d.nodes[b]?.id ?? 'unknown';
  const lane = d.lanes?.[b]?.id ?? 'unknown';
  switch (kind) {
    case 'add':
      return addActivityNode(d, { type, ...(name === undefined ? {} : { name }) });
    case 'change':
      return changeActivityNode(d, first, { type, name });
    case 'move':
      return moveActivityNode(d, first, { x: a - 3, y: b }, new Map([[first, { x: 1, y: 2 }]]));
    case 'remove':
      return removeActivityNode(d, first);
    case 'connect':
      return addActivityFlow(d, { from: first, to: second });
    case 'reconnect':
      return changeActivityFlow(d, d.flows[a]?.id ?? 'unknown', { to: second });
    case 'addLane':
      return addActivityLane(d, name ?? '');
    case 'renameLane':
      return renameActivityLane(d, lane, name ?? '');
    case 'moveLane':
      return moveActivityLane(d, lane, a);
    case 'removeLane':
      return removeActivityLane(d, lane);
    case 'assign':
      return changeActivityNode(d, first, { lane: name === undefined ? undefined : lane });
  }
  return d;
}

describe('activity diagram edits, property-based', () => {
  it('make nothing the reader refuses', () => {
    fc.assert(
      fc.property(diagrams, fc.array(edit, { maxLength: 6 }), (diagram, edits) => {
        let current = diagram;
        for (const next of edits) {
          current = apply(current, next);
          expect(parseActivityDiagram(serializeActivityDiagram(current))).toStrictEqual(current);
        }
      }),
      RUNS,
    );
  });
});
