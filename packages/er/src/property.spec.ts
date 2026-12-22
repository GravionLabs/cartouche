import {
  ER_DIAGRAM_KIND,
  ER_DIAGRAM_VERSION,
  type ErDiagram,
  erDiagramKind,
} from '@gravionlabs/cartouche-er';
import { describe } from 'vitest';
import { FIELDS } from './fields';
import { itRefusesBadInput, itRoundTrips } from './testing-arbitraries';
import { diagrams } from './testing-diagrams';

const parse = (input: string) => erDiagramKind.parse(input).model;
const serialize = (model: ErDiagram) => erDiagramKind.serialize(model);

describe('entity-relationship diagram file, property-based', () => {
  itRoundTrips(diagrams, parse, serialize);
  itRefusesBadInput(
    diagrams,
    parse,
    serialize,
    { kind: ER_DIAGRAM_KIND, version: ER_DIAGRAM_VERSION, name: 'A' },
    [...new Set(Object.values(FIELDS).flat())],
  );
});
