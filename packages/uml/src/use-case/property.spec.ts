import { ANNOTATION_FINDING_SEVERITY } from '@gravionlabs/cartouche-format';
import {
  addUseCaseElement,
  addUseCaseRelation,
  changeUseCaseElement,
  changeUseCaseRelation,
  moveUseCaseElement,
  parseUseCaseDiagram,
  removeUseCaseElement,
  setUseCaseParent,
  USE_CASE_ELEMENT_TYPES,
  USE_CASE_RELATION_KINDS,
  type UseCaseDiagram,
  validateUseCaseDiagram,
  serializeUseCaseDiagram,
  serializeUseCaseDiagramJson,
  USE_CASE_DIAGRAM_KIND,
  USE_CASE_DIAGRAM_VERSION,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { itRefusesBadInput, itRoundTrips, nonEmpty, RUNS } from '../testing-arbitraries';
import { diagrams } from './arbitraries';
import { FIELDS } from './fields';
import { successors, wayBetween } from './rules';

describe('use case diagram file, property-based', () => {
  itRoundTrips(diagrams, parseUseCaseDiagram, serializeUseCaseDiagram);
  itRefusesBadInput(
    diagrams,
    parseUseCaseDiagram,
    serializeUseCaseDiagram,
    { kind: USE_CASE_DIAGRAM_KIND, version: USE_CASE_DIAGRAM_VERSION, name: 'A' },
    [...new Set(Object.values(FIELDS).flat())],
  );
});

describe('use case diagram JSON, property-based', () => {
  itRoundTrips(diagrams, parseUseCaseDiagram, serializeUseCaseDiagramJson);
});

/** An edit with ids of the diagram, or ones it does not have. */
const edit = fc.record({
  action: fc.constantFrom('add', 'change', 'move', 'parent', 'remove', 'connect', 'reconnect'),
  a: fc.nat(5),
  b: fc.nat(5),
  type: fc.constantFrom(...USE_CASE_ELEMENT_TYPES),
  kind: fc.constantFrom(...USE_CASE_RELATION_KINDS),
  name: nonEmpty,
});

function apply(
  d: UseCaseDiagram,
  { action, a, b, type, kind, name }: typeof edit extends fc.Arbitrary<infer E> ? E : never,
): UseCaseDiagram {
  const first = d.elements[a]?.id ?? 'unknown';
  const second = d.elements[b]?.id;
  switch (action) {
    case 'add':
      return addUseCaseElement(d, { type, name, ...(second ? { parent: second } : {}) });
    case 'change':
      return changeUseCaseElement(d, first, { type, name });
    case 'move':
      return moveUseCaseElement(d, first, { x: a - 3, y: b }, new Map([[first, { x: 1, y: 2 }]]));
    case 'parent':
      return setUseCaseParent(d, first, second);
    case 'remove':
      return removeUseCaseElement(d, first);
    case 'connect':
      return addUseCaseRelation(d, { kind, from: first, to: second ?? 'unknown' });
    case 'reconnect':
      return changeUseCaseRelation(d, d.relations[a]?.id ?? 'unknown', { kind, to: second });
  }
  return d;
}

/**
 * The elements and relations with an error. Circles are left out: which relation names one depends on
 * the others, so `circling` looks at them. So are the notes and frames: an edit leaves their ids as
 * they are.
 */
const errors = (d: UseCaseDiagram) =>
  new Set(
    validateUseCaseDiagram(d)
      .filter(
        (f) =>
          f.severity === 'error' &&
          !f.code.endsWith('-cycle') &&
          !(f.code in ANNOTATION_FINDING_SEVERITY),
      )
      .map((f) => f.elementId!),
  );

/** The relations that lie on a circle that their kind may not have. */
const circling = ({ elements, relations }: UseCaseDiagram) => {
  const ids = new Set(elements.map((e) => e.id));
  const known = relations.filter((r) => ids.has(r.from) && ids.has(r.to));
  return new Set(
    known
      .filter(
        (r) =>
          (r.kind === 'include' || r.kind === 'generalization') &&
          r.from !== r.to &&
          wayBetween(successors(known, r.kind), r.to, r.from) !== undefined,
      )
      .map((r) => r.id),
  );
};

describe('use case diagram edits, property-based', () => {
  it('make nothing the reader refuses, and no new error', () => {
    fc.assert(
      fc.property(diagrams, fc.array(edit, { maxLength: 6 }), (diagram, edits) => {
        let current = diagram;
        for (const next of edits) {
          const result = apply(current, next);
          expect(parseUseCaseDiagram(serializeUseCaseDiagram(result))).toStrictEqual(result);
          for (const check of [errors, circling]) {
            const before = check(current);
            expect([...check(result)].filter((id) => !before.has(id))).toEqual([]);
          }
          current = result;
        }
      }),
      RUNS,
    );
  });
});
