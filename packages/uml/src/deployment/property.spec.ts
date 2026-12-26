import {
  addDeploymentElement,
  addDeploymentRelation,
  changeDeploymentElement,
  changeDeploymentRelation,
  DEPLOYMENT_DIAGRAM_KIND,
  DEPLOYMENT_DIAGRAM_VERSION,
  DEPLOYMENT_ELEMENT_TYPES,
  DEPLOYMENT_RELATION_KINDS,
  type DeploymentDiagram,
  moveDeploymentElement,
  parseDeploymentDiagram,
  removeDeploymentElement,
  setDeploymentParent,
  validateDeploymentDiagram,
  serializeDeploymentDiagram,
  serializeDeploymentDiagramJson,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { itRefusesBadInput, itRoundTrips, nonEmpty, RUNS } from '../testing-arbitraries';
import { diagrams } from './arbitraries';
import { FIELDS } from './fields';

describe('deployment diagram file, property-based', () => {
  itRoundTrips(diagrams, parseDeploymentDiagram, serializeDeploymentDiagram);
  itRefusesBadInput(
    diagrams,
    parseDeploymentDiagram,
    serializeDeploymentDiagram,
    { kind: DEPLOYMENT_DIAGRAM_KIND, version: DEPLOYMENT_DIAGRAM_VERSION, name: 'A' },
    [...new Set(Object.values(FIELDS).flat())],
  );
});

describe('deployment diagram JSON, property-based', () => {
  itRoundTrips(diagrams, parseDeploymentDiagram, serializeDeploymentDiagramJson);
});

/** An edit with ids of the diagram, or ones it does not have. */
const edit = fc.record({
  action: fc.constantFrom('add', 'change', 'move', 'parent', 'remove', 'connect', 'reconnect'),
  a: fc.nat(6),
  b: fc.nat(6),
  type: fc.constantFrom(...DEPLOYMENT_ELEMENT_TYPES),
  kind: fc.constantFrom(...DEPLOYMENT_RELATION_KINDS),
  name: nonEmpty,
});

function apply(
  d: DeploymentDiagram,
  { action, a, b, type, kind, name }: typeof edit extends fc.Arbitrary<infer E> ? E : never,
): DeploymentDiagram {
  const first = d.elements[a]?.id ?? 'unknown';
  const second = d.elements[b]?.id;
  switch (action) {
    case 'add':
      return addDeploymentElement(d, { type, name, ...(second ? { parent: second } : {}) });
    case 'change':
      return changeDeploymentElement(d, first, { type, name });
    case 'move':
      return moveDeploymentElement(
        d,
        first,
        { x: a - 3, y: b },
        new Map([[first, { x: 1, y: 2 }]]),
      );
    case 'parent':
      return setDeploymentParent(d, first, second);
    case 'remove':
      return removeDeploymentElement(d, first);
    case 'connect':
      return addDeploymentRelation(d, { kind, from: first, to: second ?? 'unknown' });
    case 'reconnect':
      return changeDeploymentRelation(d, d.relations[a]?.id ?? 'unknown', { kind, to: second });
  }
  return d;
}

const ERRORS = [
  'parent-cycle',
  'artifact-parent',
  'communication-path-with-artifact',
  'depends-on-node',
  'self-relation',
  'unknown-element',
  'unknown-parent',
];
/** Without the place in the list, which shifts when an edit removes an earlier one. */
const errors = (d: DeploymentDiagram) =>
  validateDeploymentDiagram(d)
    .filter((f) => ERRORS.includes(f.code))
    .map((f) => `${f.code} ${f.elementId} ${f.path[2] ?? ''}`);

describe('deployment diagram edits, property-based', () => {
  it('make nothing the reader refuses, and no new error', () => {
    fc.assert(
      fc.property(diagrams, fc.array(edit, { maxLength: 6 }), (diagram, edits) => {
        let current = diagram;
        for (const next of edits) {
          const result = apply(current, next);
          expect(parseDeploymentDiagram(serializeDeploymentDiagram(result))).toStrictEqual(result);
          const before = new Set(errors(current));
          expect(errors(result).filter((e) => !before.has(e))).toEqual([]);
          current = result;
        }
      }),
      RUNS,
    );
  });
});
