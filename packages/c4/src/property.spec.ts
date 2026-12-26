import {
  C4_DIAGRAM_KIND,
  C4_DIAGRAM_VERSION,
  parseC4Diagram,
  serializeC4Diagram,
  serializeC4DiagramJson,
} from '@gravionlabs/cartouche-c4';
import { describe } from 'vitest';
import { FIELDS } from './fields';
import { itRefusesBadInput, itRoundTrips } from './testing-arbitraries';
import { diagrams } from './testing-diagrams';

describe('C4 diagram file, property-based', () => {
  itRoundTrips(diagrams, parseC4Diagram, serializeC4Diagram);
  itRefusesBadInput(
    diagrams,
    parseC4Diagram,
    serializeC4Diagram,
    { kind: C4_DIAGRAM_KIND, version: C4_DIAGRAM_VERSION, name: 'A' },
    [...new Set(Object.values(FIELDS).flat())],
  );
});

describe('C4 diagram JSON, property-based', () => {
  itRoundTrips(diagrams, parseC4Diagram, serializeC4DiagramJson);
});
