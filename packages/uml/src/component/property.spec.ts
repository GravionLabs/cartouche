import {
  addComponentElement,
  addComponentRelation,
  changeComponentElement,
  changeComponentRelation,
  COMPONENT_DIAGRAM_KIND,
  COMPONENT_DIAGRAM_VERSION,
  COMPONENT_ELEMENT_TYPES,
  COMPONENT_RELATION_KINDS,
  type ComponentDiagram,
  moveComponentElement,
  parseComponentDiagram,
  removeComponentElement,
  setComponentParent,
  validateComponentDiagram,
  serializeComponentDiagram,
  serializeComponentDiagramJson,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { itRefusesBadInput, itRoundTrips, nonEmpty, RUNS } from '../testing-arbitraries';
import { diagrams } from './arbitraries';
import { FIELDS } from './fields';

describe('component diagram file, property-based', () => {
  itRoundTrips(diagrams, parseComponentDiagram, serializeComponentDiagram);
  itRefusesBadInput(
    diagrams,
    parseComponentDiagram,
    serializeComponentDiagram,
    { kind: COMPONENT_DIAGRAM_KIND, version: COMPONENT_DIAGRAM_VERSION, name: 'A' },
    [...new Set(Object.values(FIELDS).flat())],
  );
});

describe('component diagram JSON, property-based', () => {
  itRoundTrips(diagrams, parseComponentDiagram, serializeComponentDiagramJson);
});

/** An edit with ids of the diagram, or ones it does not have. */
const edit = fc.record({
  action: fc.constantFrom('add', 'change', 'move', 'parent', 'remove', 'connect', 'reconnect'),
  a: fc.nat(6),
  b: fc.nat(6),
  type: fc.constantFrom(...COMPONENT_ELEMENT_TYPES),
  kind: fc.constantFrom(...COMPONENT_RELATION_KINDS),
  name: nonEmpty,
});

function apply(
  d: ComponentDiagram,
  { action, a, b, type, kind, name }: typeof edit extends fc.Arbitrary<infer E> ? E : never,
): ComponentDiagram {
  const first = d.elements[a]?.id ?? 'unknown';
  const second = d.elements[b]?.id;
  switch (action) {
    case 'add':
      return addComponentElement(d, { type, name, ...(second ? { parent: second } : {}) });
    case 'change':
      return changeComponentElement(d, first, { type, name });
    case 'move':
      return moveComponentElement(d, first, { x: a - 3, y: b }, new Map([[first, { x: 1, y: 2 }]]));
    case 'parent':
      return setComponentParent(d, first, second);
    case 'remove':
      return removeComponentElement(d, first);
    case 'connect':
      return addComponentRelation(d, { kind, from: first, to: second ?? 'unknown' });
    case 'reconnect':
      return changeComponentRelation(d, d.relations[a]?.id ?? 'unknown', { kind, to: second });
  }
  return d;
}

const ERRORS = [
  'parent-cycle',
  'interface-parent',
  'package-in-component',
  'not-component-to-interface',
  'depends-on-interface',
  'self-dependency',
  'unknown-element',
  'unknown-parent',
];
/** Without the place in the list, which shifts when an edit removes an earlier one. */
const errors = (d: ComponentDiagram) =>
  validateComponentDiagram(d)
    .filter((f) => ERRORS.includes(f.code))
    .map((f) => `${f.code} ${f.elementId} ${f.path[2] ?? ''}`);

describe('component diagram edits, property-based', () => {
  it('make nothing the reader refuses, and no new error', () => {
    fc.assert(
      fc.property(diagrams, fc.array(edit, { maxLength: 6 }), (diagram, edits) => {
        let current = diagram;
        for (const next of edits) {
          const result = apply(current, next);
          expect(parseComponentDiagram(serializeComponentDiagram(result))).toStrictEqual(result);
          const before = new Set(errors(current));
          expect(errors(result).filter((e) => !before.has(e))).toEqual([]);
          current = result;
        }
      }),
      RUNS,
    );
  });
});
