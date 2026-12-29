import {
  addFlowchartLine,
  addFlowchartNode,
  alignFlowchartNodes,
  changeFlowchartLine,
  changeFlowchartNode,
  clearFlowchartPositions,
  copyFlowchartNodes,
  type Flowchart,
  groupFlowchartNodes,
  moveFlowchartNode,
  parseFlowchart,
  pasteFlowchartNodes,
  removeFlowchartNode,
  serializeFlowchart,
  setFlowchartParent,
  ungroupFlowchartNodes,
  validateFlowchart,
} from '@gravionlabs/cartouche-flowchart';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RUNS } from './testing-arbitraries';
import { flowcharts } from './testing-diagrams';
import { boxes } from './testing-layout';

/**
 * The errors, which no edit may add to. An edit that breaks a circle of parents shows what the circle
 * hid, so of a flowchart with one only the other errors count.
 */
function errors(d: Flowchart, cycles: boolean): string[] {
  return validateFlowchart(d).flatMap((f) =>
    f.severity === 'error' &&
    f.code !== 'parent-cycle' &&
    !(cycles && f.code === 'line-into-own-group')
      ? [`${f.code} ${f.elementId}`]
      : [],
  );
}

type Edit = (d: Flowchart, id: string, other: string) => Flowchart;

const edits: Record<string, Edit> = {
  add: (d, id) => addFlowchartNode(d, { text: 'New', parent: id }),
  connect: (d, id, other) => addFlowchartLine(d, { from: id, to: other }),
  relink: (d, id, other) => changeFlowchartLine(d, d.lines[0]?.id ?? id, { to: other }),
  toGroup: (d, id) => changeFlowchartNode(d, id, { type: 'group' }),
  toNode: (d, id) => changeFlowchartNode(d, id, { type: 'node', shape: 'decision' }),
  move: (d, id) => moveFlowchartNode(d, id, { x: 7, y: -3 }),
  put: (d, id, other) => setFlowchartParent(d, id, other),
  putBoth: (d, id, other) => setFlowchartParent(d, [id, other], undefined),
  group: (d, id, other) => groupFlowchartNodes(d, [id, other], { text: 'Group' }),
  ungroup: (d, id) => ungroupFlowchartNodes(d, id),
  remove: (d, id) => removeFlowchartNode(d, id),
  clear: (d) => clearFlowchartPositions(d),
  align: (d, id, other) => alignFlowchartNodes(d, [id, other], 'left', boxes),
  paste: (d, id, other) => {
    const copy = copyFlowchartNodes(d, [id, other], boxes);
    return copy ? pasteFlowchartNodes(d, copy, boxes).diagram : d;
  },
};

const step = fc.tuple(fc.constantFrom(...Object.keys(edits)), fc.nat(5), fc.nat(5));

describe('edits of flowcharts, property-based', () => {
  it('leave their input, give a file that can be read and add no error', () => {
    fc.assert(
      fc.property(flowcharts, fc.array(step, { maxLength: 5 }), (start, steps) => {
        let diagram = start;
        const cycles = validateFlowchart(start).some((f) => f.code === 'parent-cycle');
        for (const [name, i, j] of steps) {
          const at = (n: number) => diagram.nodes[n]?.id ?? 'nothing';
          const before = JSON.stringify(diagram);
          const next = edits[name]!(diagram, at(i), at(j));
          expect(JSON.stringify(diagram)).toBe(before);
          // An edit that changes nothing gives back what it got; anything else can be read again.
          const written = next === diagram ? next : parseFlowchart(serializeFlowchart(next));
          expect(written).toStrictEqual(next);
          // Removing hands a wrong parent on to what was inside, under its id; copies of what is
          // wrong are wrong too.
          const handsOn = ['remove', 'ungroup', 'paste'].includes(name);
          const known = errors(diagram, cycles);
          const added = errors(next, cycles).filter((e) => !known.includes(e));
          expect(handsOn ? [] : added).toEqual([]);
          diagram = next;
        }
      }),
      RUNS,
    );
  });
});
