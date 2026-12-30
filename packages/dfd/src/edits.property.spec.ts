import { RUNS } from '@gravionlabs/cartouche-format/testing/arbitraries';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { copyDataFlowElements, pasteDataFlowElements } from './clipboard';
import {
  addDataFlow,
  addDataFlowElement,
  alignDataFlowElements,
  changeDataFlow,
  changeDataFlowElement,
  clearDataFlowPositions,
  moveDataFlowElement,
  removeDataFlow,
  removeDataFlowElement,
  setDataFlowParent,
} from './edits';
import { DATA_FLOW_ELEMENT_TYPES, type DataFlowDiagram } from './model';
import { parseDataFlowDiagram } from './parse';
import { serializeDataFlowDiagram } from './serialize';
import { diagrams } from './testing-diagrams';
import { boxes } from './testing-layout';
import { validateDataFlowDiagram } from './validate';

const errorsOf = (d: DataFlowDiagram) =>
  validateDataFlowDiagram(d).filter((f) => f.severity === 'error');

/** The diagram without what is an error: the parents and flows that are wrong. */
const repaired = (d: DataFlowDiagram): DataFlowDiagram => {
  let next = d;
  for (let errors = errorsOf(next); errors.length > 0; errors = errorsOf(next)) {
    const { elementId } = errors[0]!;
    next = {
      ...next,
      elements: next.elements.map((e) => {
        if (e.id !== elementId) return e;
        const { parent: _, ...rest } = e;
        return rest;
      }),
      flows: next.flows.filter((f) => f.id !== elementId),
    };
  }
  return next;
};

type Edit = (d: DataFlowDiagram, id: string, other: string) => DataFlowDiagram;

const edits: Record<string, Edit> = {
  add: (d, id) => addDataFlowElement(d, { name: 'New', parent: id }),
  connect: (d, id, other) => addDataFlow(d, { from: id, to: other }),
  relink: (d, id, other) => changeDataFlow(d, d.flows[0]?.id ?? id, { to: other }),
  cut: (d, id) => removeDataFlow(d, d.flows[0]?.id ?? id),
  move: (d, id) => moveDataFlowElement(d, id, { x: 7, y: -3 }),
  put: (d, id, other) => setDataFlowParent(d, id, other),
  putBoth: (d, id, other) => setDataFlowParent(d, [id, other], undefined),
  remove: (d, id) => removeDataFlowElement(d, id),
  clear: (d) => clearDataFlowPositions(d),
  align: (d, id, other) => alignDataFlowElements(d, [id, other], 'left', boxes),
};
for (const type of DATA_FLOW_ELEMENT_TYPES) {
  edits[type] = (d, id) => changeDataFlowElement(d, id, { type });
}

const step = fc.tuple(fc.constantFrom(...Object.keys(edits)), fc.nat(5), fc.nat(5));

describe('edits of data flow diagrams, property-based', () => {
  it('leave their input and give a valid diagram that can be read, for a valid one', () => {
    fc.assert(
      fc.property(diagrams.map(repaired), fc.array(step, { maxLength: 5 }), (start, steps) => {
        let diagram = start;
        for (const [name, i, j] of steps) {
          const at = (n: number) => diagram.elements[n]?.id ?? 'nothing';
          const before = JSON.stringify(diagram);
          const next = edits[name]!(diagram, at(i), at(j));
          expect(JSON.stringify(diagram)).toBe(before);
          // An edit that changes nothing gives back what it got; anything else can be read again.
          const written =
            next === diagram ? next : parseDataFlowDiagram(serializeDataFlowDiagram(next));
          expect(written).toStrictEqual(next);
          expect(errorsOf(next)).toEqual([]);
          diagram = next;
        }
      }),
      RUNS,
    );
  });

  it('paste what was copied under ids that are unique, leaving what was there', () => {
    fc.assert(
      fc.property(diagrams.map(repaired), (diagram) => {
        fc.pre(diagram.elements.length > 0);
        const all = diagram.elements.map((e) => e.id);
        const copy = copyDataFlowElements(diagram, all, boxes)!;
        const { diagram: next } = pasteDataFlowElements(diagram, copy, boxes);
        expect(next.elements.slice(0, diagram.elements.length)).toEqual(diagram.elements);
        expect(next.elements).toHaveLength(2 * diagram.elements.length);
        expect(next.flows).toHaveLength(2 * diagram.flows.length);
        const ids = [...next.elements, ...next.flows].map((e) => e.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(errorsOf(parseDataFlowDiagram(serializeDataFlowDiagram(next)))).toEqual([]);
      }),
      RUNS,
    );
  });
});
