import { DIRECTIONS, SPACINGS } from '@gravionlabs/cartouche-format';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FLOWCHART_SHAPES, type Flowchart, type FlowchartNode } from './model';
import { collisions } from './testing-collisions';

/** Flowcharts without positions: nodes and groups in groups, lines between any of them. */
const flowcharts: fc.Arbitrary<Flowchart> = fc
  .array(
    fc.record({
      group: fc.boolean(),
      shape: fc.constantFrom(...FLOWCHART_SHAPES),
      text: fc.constantFrom('a', 'Check the order', 'two\nlines', 'x'.repeat(30)),
      parent: fc.option(fc.nat(11), { nil: undefined }),
    }),
    { maxLength: 12 },
  )
  .chain((made) => {
    const nodes = made.map(({ group, shape, text, parent }, i): FlowchartNode => {
      // Only an earlier group holds, so that there is no circle.
      const holder = parent !== undefined && parent < i && made[parent]!.group;
      return {
        id: `n${i}`,
        type: group ? 'group' : 'node',
        text,
        ...(group || shape === 'process' ? {} : { shape }),
        ...(holder ? { parent: `n${parent}` } : {}),
      };
    });
    const id = fc.constantFrom(...nodes.map((n) => n.id), 'nowhere');
    return fc.record({
      kind: fc.constant('flowchart' as const),
      version: fc.constant(1 as const),
      name: fc.constant('Random'),
      direction: fc.constantFrom(...DIRECTIONS),
      spacing: fc.constantFrom(...SPACINGS),
      nodes: fc.constant(nodes),
      lines: fc
        .array(fc.record({ from: id, to: id }), { maxLength: nodes.length > 0 ? 14 : 0 })
        .map((ends) => ends.map((end, i) => ({ ...end, id: `l${i}` }))),
    });
  });

describe('layoutFlowchart', () => {
  it('lays no node on another and keeps what lies in a group inside it', () => {
    fc.assert(
      fc.property(flowcharts, (flowchart) => {
        expect(collisions(flowchart)).toEqual([]);
      }),
      { numRuns: 300 },
    );
  });
});
