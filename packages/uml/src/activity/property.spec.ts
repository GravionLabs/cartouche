import {
  ACTIVITY_DIAGRAM_KIND,
  ACTIVITY_DIAGRAM_VERSION,
  parseActivityDiagram,
  serializeActivityDiagram,
  serializeActivityDiagramJson,
} from '@gravionlabs/cartouche-uml';
import { describe } from 'vitest';
import { itRefusesBadInput, itRoundTrips } from '../testing-arbitraries';
import { diagrams } from './arbitraries';
import { FIELDS } from './fields';

describe('activity diagram file, property-based', () => {
  itRoundTrips(diagrams, parseActivityDiagram, serializeActivityDiagram);
  itRefusesBadInput(
    diagrams,
    parseActivityDiagram,
    serializeActivityDiagram,
    { kind: ACTIVITY_DIAGRAM_KIND, version: ACTIVITY_DIAGRAM_VERSION, name: 'A' },
    [...new Set(Object.values(FIELDS).flat())],
  );
});

describe('activity diagram JSON, property-based', () => {
  itRoundTrips(diagrams, parseActivityDiagram, serializeActivityDiagramJson);
});
