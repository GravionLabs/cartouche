import {
  addC4Element,
  addC4Relation,
  alignC4Elements,
  type C4Diagram,
  changeC4Element,
  changeC4Relation,
  clearC4Positions,
  copyC4Elements,
  moveC4Element,
  parseC4Diagram,
  pasteC4Elements,
  removeC4Element,
  serializeC4Diagram,
  setC4Parent,
  validateC4Diagram,
} from '@gravionlabs/cartouche-c4';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { C4_ELEMENT_TYPES } from './model';
import { RUNS } from '@gravionlabs/cartouche-format/testing/arbitraries';
import { diagrams } from './testing-diagrams';
import { boxes } from './testing-layout';

/** The errors, which no edit may add to. */
const errors = (d: C4Diagram) =>
  validateC4Diagram(d).flatMap((f) =>
    f.severity === 'error' && f.code !== 'parent-cycle' ? [`${f.code} ${f.elementId}`] : [],
  );

type Edit = (d: C4Diagram, id: string, other: string) => C4Diagram;

const edits: Record<string, Edit> = {
  add: (d, id) => addC4Element(d, { name: 'New', parent: id }),
  relate: (d, id, other) => addC4Relation(d, { from: id, to: other }),
  relink: (d, id, other) => changeC4Relation(d, d.relations[0]?.id ?? id, { to: other }),
  move: (d, id) => moveC4Element(d, id, { x: 7, y: -3 }),
  put: (d, id, other) => setC4Parent(d, id, other),
  putBoth: (d, id, other) => setC4Parent(d, [id, other], undefined),
  remove: (d, id) => removeC4Element(d, id),
  clear: (d) => clearC4Positions(d),
  align: (d, id, other) => alignC4Elements(d, [id, other], 'left', boxes),
};
for (const type of C4_ELEMENT_TYPES) edits[type] = (d, id) => changeC4Element(d, id, { type });

const step = fc.tuple(fc.constantFrom(...Object.keys(edits)), fc.nat(5), fc.nat(5));

describe('edits of C4 diagrams, property-based', () => {
  it('leave their input, give a diagram that can be read and add no error', () => {
    fc.assert(
      fc.property(diagrams, fc.array(step, { maxLength: 5 }), (start, steps) => {
        let diagram = start;
        for (const [name, i, j] of steps) {
          const at = (n: number) => diagram.elements[n]?.id ?? 'nothing';
          const before = JSON.stringify(diagram);
          const next = edits[name]!(diagram, at(i), at(j));
          expect(JSON.stringify(diagram)).toBe(before);
          // An edit that changes nothing gives back what it got; anything else can be read again.
          const written = next === diagram ? next : parseC4Diagram(serializeC4Diagram(next));
          expect(written).toStrictEqual(next);
          // Removing hands a wrong parent on to what was inside, under its id.
          const known = name === 'remove' ? errors(next) : errors(diagram);
          expect(errors(next).filter((e) => !known.includes(e))).toEqual([]);
          diagram = next;
        }
      }),
      RUNS,
    );
  });

  it('paste what was copied under ids that are unique, leaving what was there', () => {
    fc.assert(
      fc.property(diagrams, (diagram) => {
        fc.pre(diagram.elements.length > 0);
        const copy = copyC4Elements(
          diagram,
          diagram.elements.map((e) => e.id),
          boxes,
        )!;
        const { diagram: next, ids } = pasteC4Elements(diagram, copy, boxes);
        expect(next.elements.slice(0, diagram.elements.length)).toEqual(diagram.elements);
        expect(next.elements).toHaveLength(2 * diagram.elements.length);
        const all = [...next.elements, ...next.relations].map((e) => e.id);
        expect(new Set(all).size).toBe(all.length);
        expect(ids.every((id) => all.includes(id))).toBe(true);
        expect(() => parseC4Diagram(serializeC4Diagram(next))).not.toThrow();
      }),
      RUNS,
    );
  });
});
